"""weather.py - everything that talks to the OpenWeatherMap API.

This file has three jobs:
  1. Send requests (with timeouts, caching and friendly error messages).
  2. Turn OpenWeatherMap's big JSON into small, clean dictionaries.
  3. Offer three simple functions for app.py to call:
        get_current_weather(), get_forecast(), get_weather()
"""
import time
from datetime import datetime, timedelta, timezone

import requests

from config import Config


class WeatherError(Exception):
    """An error whose message is safe and friendly to show to the user."""

    def __init__(self, message, status_code=500):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


# --------------------------------------------------------------------------
# Tiny in-memory cache: saves API calls (the free plan has a rate limit).
# --------------------------------------------------------------------------
_cache = {}


def _cache_get(key):
    entry = _cache.get(key)
    if entry and time.time() - entry[0] < Config.CACHE_SECONDS:
        return entry[1]
    _cache.pop(key, None)
    return None


def _cache_set(key, value):
    if len(_cache) > 200:          # keep memory use small
        _cache.clear()
    _cache[key] = (time.time(), value)


# --------------------------------------------------------------------------
# Low-level request helper
# --------------------------------------------------------------------------
def _request(path, params):
    """Call one OpenWeatherMap endpoint and return the decoded JSON."""
    if not Config.API_KEY:
        raise WeatherError(
            "The weather service is not set up yet: the API key is missing. "
            "Add OPENWEATHER_API_KEY to the .env file and restart the server.",
            500,
        )

    cache_key = (path, tuple(sorted(params.items())))
    cached = _cache_get(cache_key)
    if cached is not None:
        return cached

    try:
        response = requests.get(
            f"{Config.BASE_URL}{path}",
            params={**params, "appid": Config.API_KEY},
            timeout=Config.REQUEST_TIMEOUT,
        )
    except requests.exceptions.Timeout:
        raise WeatherError("The weather service took too long to respond. Please try again.", 504)
    except requests.exceptions.ConnectionError:
        raise WeatherError("Could not reach the weather service. Please check your internet connection.", 503)
    except requests.exceptions.RequestException:
        raise WeatherError("Something went wrong while contacting the weather service.", 502)

    if response.status_code == 401:
        raise WeatherError(
            "The weather API key was rejected. Check that it is correct - "
            "brand-new keys can take up to 2 hours to activate.",
            500,
        )
    if response.status_code == 404:
        raise WeatherError("We could not find that location.", 404)
    if response.status_code == 429:
        raise WeatherError("Too many requests right now. Please wait a minute and try again.", 429)
    if response.status_code != 200:
        raise WeatherError("The weather service is having trouble. Please try again soon.", 502)

    try:
        data = response.json()
    except ValueError:
        raise WeatherError("The weather service sent an unexpected response.", 502)

    _cache_set(cache_key, data)
    return data


# --------------------------------------------------------------------------
# Input handling
# --------------------------------------------------------------------------
def geocode(city):
    """Turn a city name into coordinates using the Geocoding API."""
    city = (city or "").strip()
    if not city:
        raise WeatherError("Please type a city name before searching.", 400)
    if len(city) > 100:
        raise WeatherError("That city name is too long.", 400)

    results = _request("/geo/1.0/direct", {"q": city, "limit": 1})
    if not isinstance(results, list) or not results:
        raise WeatherError(
            f"We couldn't find a city called \"{city}\". Check the spelling or try adding a country, e.g. \"Paris, FR\".",
            404,
        )
    place = results[0]
    try:
        return {
            "lat": float(place["lat"]),
            "lon": float(place["lon"]),
            "name": place.get("name", city),
            "state": place.get("state", ""),
            "country": place.get("country", ""),
        }
    except (KeyError, TypeError, ValueError):
        raise WeatherError("The weather service sent an unexpected response.", 502)


def _parse_coords(lat, lon):
    try:
        lat, lon = float(lat), float(lon)
    except (TypeError, ValueError):
        raise WeatherError("Those coordinates are not valid.", 400)
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise WeatherError("Those coordinates are out of range.", 400)
    return lat, lon


def resolve_location(city=None, lat=None, lon=None):
    """Return (lat, lon, place) from either a city name or coordinates."""
    if lat not in (None, "") and lon not in (None, ""):
        lat, lon = _parse_coords(lat, lon)
        return lat, lon, None
    place = geocode(city)
    return place["lat"], place["lon"], place


# --------------------------------------------------------------------------
# Time helpers - the API gives UTC timestamps plus the city's UTC offset.
# --------------------------------------------------------------------------
def _local(timestamp, offset_seconds):
    return datetime.fromtimestamp(timestamp, tz=timezone(timedelta(seconds=offset_seconds)))


def _clock(timestamp, offset_seconds):
    return _local(timestamp, offset_seconds).strftime("%I:%M %p").lstrip("0")


# --------------------------------------------------------------------------
# Turning raw JSON into clean dictionaries
# --------------------------------------------------------------------------
def parse_current(raw, place=None):
    try:
        offset = raw["timezone"]
        condition = raw["weather"][0]
        main = raw["main"]
        sys_info = raw.get("sys", {})
        now = _local(raw["dt"], offset)

        city = (place or {}).get("name") or raw.get("name") or "Selected location"
        return {
            "city": city,
            "region": (place or {}).get("state", ""),
            "country": sys_info.get("country") or (place or {}).get("country", ""),
            "local_time": now.strftime("%A, %d %b") + " \u00b7 " + now.strftime("%I:%M %p").lstrip("0"),
            "timestamp": raw["dt"],
            "timezone_offset": offset,
            "temp": round(main["temp"], 1),
            "feels_like": round(main["feels_like"], 1),
            "temp_min": round(main["temp_min"], 1),
            "temp_max": round(main["temp_max"], 1),
            "condition": condition["main"],
            "description": condition["description"].capitalize(),
            "icon": condition["icon"],
            "weather_id": condition["id"],
            "humidity": main["humidity"],
            "pressure": main["pressure"],
            "wind_speed": raw["wind"]["speed"],            # metres / second
            "visibility_km": round(raw.get("visibility", 10000) / 1000, 1),
            "clouds": raw.get("clouds", {}).get("all", 0),
            "sunrise": _clock(sys_info["sunrise"], offset),
            "sunset": _clock(sys_info["sunset"], offset),
            "sunrise_ts": sys_info["sunrise"],
            "sunset_ts": sys_info["sunset"],
        }
    except (KeyError, IndexError, TypeError, AttributeError):
        raise WeatherError("The weather service sent incomplete data. Please try again.", 502)


def parse_forecast(raw):
    try:
        offset = raw["city"]["timezone"]
        items = raw["list"]
        if not items:
            raise KeyError("list")

        # Hourly: the next 24 hours = 8 slots of 3 hours.
        hourly = []
        for item in items[:8]:
            when = _local(item["dt"], offset)
            hourly.append({
                "time": when.strftime("%I %p").lstrip("0"),
                "day": when.strftime("%a"),
                "temp": round(item["main"]["temp"], 1),
                "icon": item["weather"][0]["icon"],
                "weather_id": item["weather"][0]["id"],
                "description": item["weather"][0]["description"].capitalize(),
                "pop": round(item.get("pop", 0) * 100),
            })

        # Daily: group the 3-hour slots by the city's local date.
        by_date = {}
        for item in items:
            when = _local(item["dt"], offset)
            by_date.setdefault(when.date(), []).append((when, item))

        today = datetime.now(timezone(timedelta(seconds=offset))).date()
        daily = []
        for date, entries in list(by_date.items())[:5]:
            low = min(e[1]["main"]["temp_min"] for e in entries)
            high = max(e[1]["main"]["temp_max"] for e in entries)
            # Use the slot closest to midday as the day's "face".
            _, rep = min(entries, key=lambda e: abs(e[0].hour - 12))
            daily.append({
                "label": "Today" if date == today else date.strftime("%A"),
                "date": date.strftime("%d %b"),
                "temp_min": round(low, 1),
                "temp_max": round(high, 1),
                "condition": rep["weather"][0]["main"],
                "description": rep["weather"][0]["description"].capitalize(),
                "icon": rep["weather"][0]["icon"][:2] + "d",      # always the daytime icon
                "weather_id": rep["weather"][0]["id"],
                "pop": round(max(e[1].get("pop", 0) for e in entries) * 100),
            })

        return {"hourly": hourly, "daily": daily}
    except (KeyError, IndexError, TypeError, AttributeError):
        raise WeatherError("The forecast data was incomplete. Please try again.", 502)


# --------------------------------------------------------------------------
# Public functions used by app.py
# --------------------------------------------------------------------------
def get_current_weather(city=None, lat=None, lon=None):
    lat, lon, place = resolve_location(city, lat, lon)
    raw = _request("/data/2.5/weather", {"lat": lat, "lon": lon, "units": "metric"})
    return parse_current(raw, place)


def get_forecast(city=None, lat=None, lon=None):
    lat, lon, _ = resolve_location(city, lat, lon)
    raw = _request("/data/2.5/forecast", {"lat": lat, "lon": lon, "units": "metric"})
    return parse_forecast(raw)


def get_weather(city=None, lat=None, lon=None):
    """Current weather + forecast in one go (the geocoding step runs only once)."""
    lat, lon, place = resolve_location(city, lat, lon)
    current_raw = _request("/data/2.5/weather", {"lat": lat, "lon": lon, "units": "metric"})
    forecast_raw = _request("/data/2.5/forecast", {"lat": lat, "lon": lon, "units": "metric"})
    return {"current": parse_current(current_raw, place), "forecast": parse_forecast(forecast_raw)}

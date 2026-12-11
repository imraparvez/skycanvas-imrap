"""Automated tests. They use FAKE API responses, so they need no internet or API key.

Run from the project folder with:   python -m unittest discover -s tests -v
"""
import os
import sys
import unittest
from unittest.mock import MagicMock, patch

import requests

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import weather                       # noqa: E402
from app import app                  # noqa: E402
from config import Config            # noqa: E402

TZ = 19800  # India, UTC+5:30
BASE = 1765382400  # a fixed timestamp so tests are repeatable

GEO = [{"name": "Bengaluru", "lat": 12.97, "lon": 77.59, "country": "IN", "state": "Karnataka"}]

CURRENT = {
    "weather": [{"id": 800, "main": "Clear", "description": "clear sky", "icon": "01d"}],
    "main": {"temp": 27.4, "feels_like": 28.1, "temp_min": 25.0, "temp_max": 29.2, "pressure": 1014, "humidity": 52},
    "visibility": 10000, "wind": {"speed": 3.1}, "clouds": {"all": 4},
    "dt": BASE, "timezone": TZ, "name": "Bengaluru",
    "sys": {"country": "IN", "sunrise": BASE - 14000, "sunset": BASE + 20000},
}


def make_forecast():
    items = []
    for i in range(40):
        items.append({
            "dt": BASE + i * 10800,
            "main": {"temp": 20 + (i % 8), "temp_min": 18 + (i % 8), "temp_max": 22 + (i % 8)},
            "weather": [{"id": 500, "main": "Rain", "description": "light rain", "icon": "10n"}],
            "pop": 0.4,
        })
    return {"list": items, "city": {"timezone": TZ}}


def fake_response(status=200, payload=None):
    r = MagicMock()
    r.status_code = status
    r.json.return_value = payload
    return r


def router(path_payloads):
    """Return a fake requests.get that answers by URL path."""
    def _get(url, params=None, timeout=None):
        for key, payload in path_payloads.items():
            if key in url:
                return fake_response(200, payload)
        return fake_response(404, {})
    return _get


class WeatherLogicTests(unittest.TestCase):
    def setUp(self):
        weather._cache.clear()
        Config.API_KEY = "test-key"

    @patch("weather.requests.get")
    def test_current_weather_is_parsed(self, mock_get):
        mock_get.side_effect = router({"/geo/": GEO, "/weather": CURRENT})
        data = weather.get_current_weather(city="Bengaluru")
        self.assertEqual(data["city"], "Bengaluru")
        self.assertEqual(data["country"], "IN")
        self.assertEqual(data["temp"], 27.4)
        self.assertEqual(data["humidity"], 52)
        self.assertEqual(data["description"], "Clear sky")
        self.assertEqual(data["visibility_km"], 10.0)

    @patch("weather.requests.get")
    def test_forecast_has_hourly_and_five_days(self, mock_get):
        mock_get.side_effect = router({"/geo/": GEO, "/forecast": make_forecast()})
        data = weather.get_forecast(city="Bengaluru")
        self.assertEqual(len(data["hourly"]), 8)
        self.assertEqual(len(data["daily"]), 5)
        for day in data["daily"]:
            self.assertLessEqual(day["temp_min"], day["temp_max"])
            self.assertTrue(day["icon"].endswith("d"))

    @patch("weather.requests.get")
    def test_unknown_city(self, mock_get):
        mock_get.side_effect = router({"/geo/": []})
        with self.assertRaises(weather.WeatherError) as ctx:
            weather.get_current_weather(city="Asdfghjkl")
        self.assertEqual(ctx.exception.status_code, 404)

    def test_empty_city(self):
        with self.assertRaises(weather.WeatherError) as ctx:
            weather.get_current_weather(city="   ")
        self.assertEqual(ctx.exception.status_code, 400)

    def test_missing_api_key(self):
        Config.API_KEY = ""
        with self.assertRaises(weather.WeatherError) as ctx:
            weather.get_current_weather(city="London")
        self.assertIn("API key", ctx.exception.message)

    def test_bad_coordinates(self):
        with self.assertRaises(weather.WeatherError):
            weather.get_current_weather(lat="abc", lon="10")
        with self.assertRaises(weather.WeatherError):
            weather.get_current_weather(lat="200", lon="10")

    @patch("weather.requests.get")
    def test_http_errors(self, mock_get):
        for status, expected in [(401, 500), (429, 429), (500, 502)]:
            weather._cache.clear()
            mock_get.side_effect = None
            mock_get.return_value = fake_response(status, {})
            with self.assertRaises(weather.WeatherError) as ctx:
                weather.get_current_weather(city="London")
            self.assertEqual(ctx.exception.status_code, expected)

    @patch("weather.requests.get")
    def test_network_problems(self, mock_get):
        mock_get.side_effect = requests.exceptions.Timeout()
        with self.assertRaises(weather.WeatherError) as ctx:
            weather.get_current_weather(city="London")
        self.assertEqual(ctx.exception.status_code, 504)
        weather._cache.clear()
        mock_get.side_effect = requests.exceptions.ConnectionError()
        with self.assertRaises(weather.WeatherError) as ctx:
            weather.get_current_weather(city="London")
        self.assertEqual(ctx.exception.status_code, 503)

    @patch("weather.requests.get")
    def test_incomplete_data(self, mock_get):
        mock_get.side_effect = router({"/geo/": GEO, "/weather": {"weather": []}})
        with self.assertRaises(weather.WeatherError) as ctx:
            weather.get_current_weather(city="Bengaluru")
        self.assertEqual(ctx.exception.status_code, 502)


class RouteTests(unittest.TestCase):
    def setUp(self):
        weather._cache.clear()
        Config.API_KEY = "test-key"
        self.client = app.test_client()

    def test_home_page(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"SkyCanvas", response.data)

    @patch("weather.requests.get")
    def test_api_weather(self, mock_get):
        mock_get.side_effect = router({"/geo/": GEO, "/weather": CURRENT, "/forecast": make_forecast()})
        response = self.client.get("/api/weather?city=Bengaluru")
        self.assertEqual(response.status_code, 200)
        body = response.get_json()
        self.assertIn("current", body)
        self.assertEqual(len(body["forecast"]["daily"]), 5)

    def test_api_empty_search(self):
        response = self.client.get("/api/weather?city=")
        self.assertEqual(response.status_code, 400)
        self.assertIn("error", response.get_json())

    @patch("weather.requests.get")
    def test_api_invalid_city(self, mock_get):
        mock_get.side_effect = router({"/geo/": []})
        response = self.client.get("/api/weather?city=zzzzzz")
        self.assertEqual(response.status_code, 404)

    def test_unknown_api_path(self):
        self.assertEqual(self.client.get("/api/nope").status_code, 404)

    def test_health(self):
        self.assertEqual(self.client.get("/health").get_json(), {"status": "ok"})


if __name__ == "__main__":
    unittest.main()

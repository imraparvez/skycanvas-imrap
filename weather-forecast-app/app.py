"""app.py - the Flask web server (routes only; the weather logic is in weather.py)."""
import logging

from flask import Flask, jsonify, render_template, request
from werkzeug.exceptions import HTTPException

from config import Config
from weather import WeatherError, get_current_weather, get_forecast, get_weather

app = Flask(__name__)
logging.basicConfig(level=logging.INFO)


def _query_args():
    """Read ?city=... or ?lat=...&lon=... from the URL."""
    return {
        "city": request.args.get("city", "").strip(),
        "lat": request.args.get("lat"),
        "lon": request.args.get("lon"),
    }


@app.route("/")
def home():
    """The dashboard page."""
    return render_template("index.html", default_city=Config.DEFAULT_CITY)


@app.route("/api/current")
def api_current():
    """Current weather only."""
    return jsonify(get_current_weather(**_query_args()))


@app.route("/api/forecast")
def api_forecast():
    """Hourly (24h) and 5-day forecast only."""
    return jsonify(get_forecast(**_query_args()))


@app.route("/api/weather")
def api_weather():
    """Current weather + forecast together (used by the dashboard).
    Works with ?city=Tokyo or with ?lat=35.6&lon=139.7 (browser location)."""
    return jsonify(get_weather(**_query_args()))


@app.route("/health")
def health():
    """Used by hosting platforms to check the app is alive."""
    return jsonify({"status": "ok"})


# ---------------------- friendly error handling -------------------------
@app.errorhandler(WeatherError)
def handle_weather_error(error):
    return jsonify({"error": error.message}), error.status_code


@app.errorhandler(404)
def handle_404(error):
    if request.path.startswith("/api/"):
        return jsonify({"error": "That API address does not exist."}), 404
    return "Page not found", 404


@app.errorhandler(Exception)
def handle_unexpected(error):
    if isinstance(error, HTTPException):          # 405, 400... keep their normal behaviour
        return error
    app.logger.exception("Unexpected error: %s", error)    # full details stay in the terminal
    return jsonify({"error": "Something went wrong on our side. Please try again."}), 500


if __name__ == "__main__":
    app.run(debug=Config.DEBUG)

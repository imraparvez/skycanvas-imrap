# SkyCanvas - A Living Sky Weather Dashboard

> Every city has its own sky.

SkyCanvas is a Flask weather app with an unusual idea: **the background is the weather**.
Search any city and the page turns into that city's real sky - blue day or starry night,
drifting clouds, falling rain, snow, fog or lightning - with the sun or moon placed where
it really is right now in that city.

## Screenshots

> Add your own screenshots after running the app (see "Add screenshots" below).

| Clear day | Rainy night | Mobile |
|-----------|-------------|--------|
| ![Clear day](screenshots/clear-day.png) | ![Rainy night](screenshots/rain-night.png) | ![Mobile](screenshots/mobile.png) |

## Features

- Search any city in the world, with friendly errors for unknown or empty input
- Loading animation while data is fetched
- Current weather: city and country, temperature, feels-like, min/max, condition,
  description, icon, humidity, wind, pressure, visibility, sunrise and sunset
- Hourly forecast for the next 24 hours (with chance of rain)
- 5-day forecast with a temperature range bar for each day
- **Living sky background** that matches condition and day/night
- **Sun path card** showing how far the sun has travelled across the sky
- Current location weather (browser geolocation, only with your permission)
- Celsius / Fahrenheit switch (also changes wind to mph and visibility to miles)
- Recently searched cities (remembered in your browser) and a refresh button
- Responsive layout for mobile, tablet and desktop
- Respects "reduce motion" accessibility settings
- Automated tests that run without internet or an API key

## Technologies

| Part | Tools |
|------|-------|
| Backend | Python 3, Flask, Requests, python-dotenv, datetime, JSON |
| Frontend | HTML5, CSS3, vanilla JavaScript, Canvas API, inline SVG icons |
| API | OpenWeatherMap (Current Weather, 5-day/3-hour Forecast, Geocoding) |
| Hosting | Render (free tier) with gunicorn |

## Project structure

```
weather-forecast-app/
├── app.py              Flask server: routes (/, /api/weather, /api/current, /api/forecast, /health)
├── config.py           Loads settings and the API key from .env
├── weather.py          Calls OpenWeatherMap, caches, handles errors, cleans the JSON
├── requirements.txt    Python libraries to install
├── Procfile            Tells the hosting platform how to start the app
├── .env                YOUR secret API key (never uploaded to GitHub)
├── .env.example        Safe template showing which settings exist
├── .gitignore          Tells Git which files to never upload (.env, venv...)
├── README.md           This file
├── templates/
│   └── index.html      The page structure
├── static/
│   ├── css/style.css   All styling, animations and responsive rules
│   ├── js/script.js    Icons, the living-sky canvas, fetching and rendering data
│   └── images/favicon.svg
└── tests/
    └── test_weather.py Automated tests with fake API responses
```

## Installation (Windows, step by step)

### 1. Install the tools
- **Python 3.10+** from https://www.python.org/downloads/ - tick **"Add Python to PATH"** during install.
- **VS Code** from https://code.visualstudio.com/ (install the "Python" extension).
- **Git** from https://git-scm.com/ (needed later for GitHub).

Check Python in a terminal: `python --version`

### 2. Open the project in VS Code
1. Unzip the project folder somewhere simple, e.g. `C:\Projects\weather-forecast-app`.
2. In VS Code: **File > Open Folder...** and choose that folder.
3. Open the terminal: **Terminal > New Terminal**.

### 3. Create and activate a virtual environment
```
python -m venv venv
venv\Scripts\activate
```
If PowerShell blocks it, run once: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, then activate again.
You should see `(venv)` at the start of the terminal line.

### 4. Install the libraries
```
pip install -r requirements.txt
```

## API setup

1. Create a free account at https://home.openweathermap.org/users/sign_up
2. Open https://home.openweathermap.org/api_keys and copy your key.
3. Open the `.env` file in the project and replace `your_api_key_here`:
   ```
   OPENWEATHER_API_KEY=paste_your_real_key_here
   ```
4. Save the file. **New keys can take up to 2 hours to start working** - a "key rejected" message in the first hours is normal.

## Run the application

```
python app.py
```
Open http://127.0.0.1:5000 in your browser. Stop the server with `Ctrl + C`.

## Run the tests

```
python -m unittest discover -s tests -v
```

## Manual testing checklist

Search each of these and confirm the dashboard updates: **Bengaluru, Mumbai, Delhi, London, New York, Tokyo**.
Then check:
- [ ] `asdfghjkl` shows "We couldn't find a city..."
- [ ] An empty search shows "Please type a city name..."
- [ ] Temperature, humidity and condition match https://openweathermap.org for the same city
- [ ] The °C / °F switch updates every temperature, wind and visibility
- [ ] Hourly (8 slots) and 5-day forecasts appear
- [ ] Turn off Wi-Fi and search: a connection message appears
- [ ] Press F12, toggle the device toolbar and check a phone-sized screen
- [ ] Location button works after you click "Allow"

## Upload to GitHub

1. Sign in at https://github.com and click **New repository**. Name: `skycanvas-weather-app`. Do **not** tick "Add a README".
2. Description to paste: *"A Flask weather dashboard with a living, animated sky that matches real conditions - live weather, hourly and 5-day forecasts, built with Python, Flask and OpenWeatherMap."*
3. In the VS Code terminal (inside the project folder):
   ```
   git init
   git add .
   git commit -m "Initial commit: SkyCanvas weather app"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/skycanvas-weather-app.git
   git push -u origin main
   ```
4. **Check that `.env` is NOT on GitHub.** The `.gitignore` file blocks it, but always look at the file list on the repo page. If you ever pushed your key, delete it on the OpenWeatherMap site and create a new one.

### Add screenshots
1. Create a folder called `screenshots` in the project.
2. Take screenshots of the app (Windows: `Win + Shift + S`), save as `clear-day.png`, `rain-night.png`, `mobile.png`.
3. Commit and push: `git add .`, `git commit -m "Add screenshots"`, `git push`.

## Deploy on Render (free)

1. Sign up at https://render.com with your GitHub account.
2. **New > Web Service**, select your repository.
3. Settings:
   - **Runtime:** Python 3
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `gunicorn app:app`
4. Under **Environment Variables** add `OPENWEATHER_API_KEY` = your real key. (The key lives here, not in the code.)
5. Click **Create Web Service** and wait for the build.
6. Open your `onrender.com` link and verify: weather loads, search works, `/health` shows `{"status": "ok"}`, and the location button works (HTTPS is required for it, and Render provides it).

The free tier sleeps after inactivity, so the first load can take about 50 seconds.

## How it works

```
Browser (script.js)  --fetch /api/weather?city=Tokyo-->  Flask (app.py)
                                                           |
                                                       weather.py
                                          Geocoding -> Current -> Forecast
                                                           |
Browser draws the dashboard + sky  <------ clean JSON -----+
```

The server always returns metric values; the browser converts to Fahrenheit, so
switching units never needs a new request. Responses are cached for 5 minutes to protect the free API limit.

## Error handling

Invalid city, empty input, no internet, request timeout, wrong or inactive API key,
rate limit (429), service errors and unexpected responses all produce a friendly message.
Technical details are logged in the terminal only.

## Future improvements

- City name autocomplete suggestions
- Air quality index and UV index
- Weather alerts and severe-weather warnings
- Saved favourite cities with a dashboard of several cities
- Dark/light toggle and more sky themes (aurora, sandstorm)
- Docker support and CI with GitHub Actions
- Real moon phase on the night sky

## License

MIT - free to use for learning and portfolios.

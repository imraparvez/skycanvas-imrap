/* ==========================================================================
   SkyCanvas - script.js
   Part 1: icons + helpers
   Part 2: the "living sky" canvas (rain, snow, clouds, stars, lightning...)
   Part 3: dashboard logic (search, fetch, render, units, recent searches)
   ========================================================================== */
"use strict";

/* ==========================================================================
   PART 1 - Weather icons (inline SVG, so they work offline and look crisp)
   ========================================================================== */

/** Convert an OpenWeatherMap condition id into one of our simple groups. */
function weatherGroup(id) {
  if (id >= 200 && id < 300) return "thunder";
  if (id >= 300 && id < 400) return "drizzle";
  if (id >= 500 && id < 600) return "rain";
  if (id >= 600 && id < 700) return "snow";
  if (id >= 700 && id < 800) return "mist";
  if (id === 800) return "clear";
  if (id === 801 || id === 802) return "partly";
  return "clouds";
}

const SVG = {
  sun() {
    let rays = "";
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const x1 = (32 + Math.cos(a) * 18).toFixed(1), y1 = (32 + Math.sin(a) * 18).toFixed(1);
      const x2 = (32 + Math.cos(a) * 25).toFixed(1), y2 = (32 + Math.sin(a) * 25).toFixed(1);
      rays += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
    }
    return `<g stroke="#FFC93C" stroke-width="3.5" stroke-linecap="round">${rays}</g><circle cx="32" cy="32" r="12" fill="#FFD34E"/>`;
  },
  moon() {
    return `<path d="M38 12A20 20 0 0 0 38 52A30 30 0 0 1 38 12Z" fill="#EAF0FF"/>`;
  },
  cloud(dark) {
    return `<path d="M20 46a10 10 0 0 1 1-20 14 14 0 0 1 27 4 8 8 0 0 1-1 16z" fill="${dark ? "#AEB9CC" : "#FFFFFF"}"/>`;
  },
};

/** Build an icon. `night` switches the sun for the moon. */
function weatherIcon(id, iconCode) {
  const group = weatherGroup(id);
  const night = String(iconCode || "").endsWith("n");
  const body = night ? SVG.moon() : SVG.sun();
  let inner = "";

  switch (group) {
    case "clear":
      inner = body;
      break;
    case "partly":
      inner = `<g transform="translate(3 -2) scale(.72)">${body}</g>${SVG.cloud(false)}`;
      break;
    case "clouds":
      inner = `<g transform="translate(14 -4) scale(.7)" opacity=".85"><path d="M20 46a10 10 0 0 1 1-20 14 14 0 0 1 27 4 8 8 0 0 1-1 16z" fill="#D5DCE8"/></g>${SVG.cloud(false)}`;
      break;
    case "drizzle":
      inner = `${SVG.cloud(true)}<g stroke="#7CC4FF" stroke-width="2.5" stroke-linecap="round"><path d="M25 51l-1.5 4M34 51l-1.5 4M43 51l-1.5 4"/></g>`;
      break;
    case "rain":
      inner = `${SVG.cloud(true)}<g stroke="#4FB3FF" stroke-width="3" stroke-linecap="round"><path d="M24 50l-3 8M33 50l-3 8M42 50l-3 8"/></g>`;
      break;
    case "thunder":
      inner = `${SVG.cloud(true)}<polygon points="34,46 26,58 32,58 29,66 42,52 36,52 39,46" fill="#FFD34E"/>`;
      break;
    case "snow":
      inner = `${SVG.cloud(false)}<g fill="#FFFFFF"><circle cx="24" cy="54" r="2.4"/><circle cx="33" cy="58" r="2.4"/><circle cx="42" cy="54" r="2.4"/></g>`;
      break;
    case "mist":
      inner = `<g stroke="#D3DCE8" stroke-width="4" stroke-linecap="round"><path d="M14 24h36M10 34h40M18 44h36M12 54h30"/></g>`;
      break;
  }
  return `<svg viewBox="0 0 64 64" aria-hidden="true">${inner}</svg>`;
}

const DROP_ICON = `<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M5 0C5 0 1 4.5 1 6.6a4 4 0 0 0 8 0C9 4.5 5 0 5 0z" fill="currentColor"/></svg>`;

function escapeHTML(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* ==========================================================================
   PART 2 - The living sky
   The colours, clouds, rain, snow, stars, lightning and the position of the
   sun / moon all follow the real weather of the city you searched for.
   ========================================================================== */
const Sky = (() => {
  const canvas = document.getElementById("sky");
  const ctx = canvas.getContext("2d");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const motion = reduceMotion ? 0 : 1;

  // [top colour, bottom colour] for every weather group, day and night
  const PALETTE = {
    clear:   { day: [[30, 110, 210], [135, 200, 250]], night: [[5, 12, 40], [28, 45, 95]] },
    partly:  { day: [[60, 120, 190], [160, 205, 240]], night: [[10, 18, 50], [35, 52, 100]] },
    clouds:  { day: [[95, 120, 150], [170, 190, 210]], night: [[14, 20, 40], [40, 52, 80]] },
    drizzle: { day: [[60, 80, 110], [120, 140, 165]], night: [[10, 15, 32], [30, 40, 65]] },
    rain:    { day: [[60, 80, 110], [120, 140, 165]], night: [[10, 15, 32], [30, 40, 65]] },
    thunder: { day: [[38, 48, 75], [85, 95, 125]], night: [[6, 8, 22], [22, 26, 50]] },
    snow:    { day: [[120, 150, 185], [210, 225, 240]], night: [[18, 28, 55], [60, 78, 115]] },
    mist:    { day: [[120, 140, 160], [190, 200, 210]], night: [[20, 28, 45], [55, 65, 85]] },
  };
  const CLOUD_COUNT = { clear: 2, partly: 5, clouds: 9, drizzle: 8, rain: 10, thunder: 10, snow: 8, mist: 3 };
  const CLOUD_RGB = {
    clear: [255, 255, 255], partly: [255, 255, 255], clouds: [245, 247, 250],
    drizzle: [120, 130, 150], rain: [90, 100, 122], thunder: [55, 60, 82],
    snow: [228, 234, 242], mist: [212, 217, 222],
  };
  const STAR_VISIBILITY = { clear: 1, partly: 0.7, clouds: 0.3, mist: 0.15 };
  const BODY_VISIBILITY = { clear: 1, partly: 0.95, clouds: 0.3, mist: 0.35, snow: 0.25 };

  let w = 0, h = 0;
  let cfg = { group: "clear", night: false, t: 0.5 };
  const colour = { top: [30, 110, 210], bot: [135, 200, 250] };
  let target = PALETTE.clear.day;
  let clouds = [], drops = [], flakes = [], stars = [], bands = [];
  let puffSprite = null;
  let flash = 0, last = performance.now(), time = 0;

  const rand = (a, b) => a + Math.random() * (b - a);
  const mix = (a, b, f) => a + (b - a) * f;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    build();
  }

  /** A soft round "puff" image; clouds are made from many puffs. */
  function makePuff(rgb) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.95)`);
    grad.addColorStop(0.55, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.5)`);
    grad.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    return c;
  }

  /** (Re)create all particles for the current weather. */
  function build() {
    const { group, night } = cfg;
    const base = CLOUD_RGB[group];
    const rgb = night ? [base[0] * 0.3 + 10, base[1] * 0.35 + 18, base[2] * 0.45 + 40] : base;
    puffSprite = makePuff(rgb);

    clouds = [];
    const scale = Math.max(0.6, Math.min(1.3, w / 1100));
    for (let i = 0; i < CLOUD_COUNT[group]; i++) {
      const puffs = [];
      for (let p = 0; p < 6; p++) {
        puffs.push({ dx: p * 42 + rand(-10, 10), dy: rand(-18, 14) - (p > 0 && p < 5 ? 14 : 0), r: 46 + rand(0, 30) });
      }
      clouds.push({
        x: rand(-250, w), y: rand(h * 0.04, h * 0.48),
        s: rand(0.7, 1.5) * scale, v: rand(6, 20), a: rand(0.4, 0.85), puffs,
      });
    }

    drops = [];
    if (motion && (group === "rain" || group === "drizzle" || group === "thunder")) {
      const factor = group === "drizzle" ? 0.5 : group === "thunder" ? 1.4 : 1;
      const count = Math.round(Math.max(80, Math.min(260, (w * h) / 9000)) * factor);
      for (let i = 0; i < count; i++) {
        drops.push({ x: rand(0, w + 120), y: rand(-h, h), len: rand(10, 22), v: rand(700, 1000) * (group === "thunder" ? 1.2 : 1) });
      }
    }

    flakes = [];
    if (group === "snow") {
      const count = Math.round(Math.max(60, Math.min(180, (w * h) / 12000)));
      for (let i = 0; i < count; i++) {
        flakes.push({ x: rand(0, w), y: rand(0, h), r: rand(1.2, 3.4), v: rand(30, 70), ph: rand(0, 6.28), amp: rand(8, 24) });
      }
    }

    stars = [];
    if (night && STAR_VISIBILITY[group]) {
      for (let i = 0; i < 150; i++) {
        stars.push({ x: rand(0, w), y: rand(0, h * 0.75), r: rand(0.4, 1.4), ph: rand(0, 6.28), sp: rand(0.8, 2.4) });
      }
    }

    bands = [];
    if (group === "mist") {
      for (let i = 0; i < 6; i++) bands.push({ x: rand(-400, w), y: rand(h * 0.25, h * 0.95), hh: rand(70, 150), v: rand(8, 22) });
    }
  }

  /** Where the sun / moon sits (follows the real time in the searched city). */
  function bodyPosition() {
    const t = Math.max(0, Math.min(1, cfg.t));
    const x = w * (0.12 + 0.76 * t);
    const y = h * (0.34 - 0.24 * Math.sin(Math.PI * t));
    return { x, y };
  }

  function drawBackground(dt) {
    const k = Math.min(1, dt * 2.2);
    for (let i = 0; i < 3; i++) {
      colour.top[i] = mix(colour.top[i], target[0][i], k);
      colour.bot[i] = mix(colour.bot[i], target[1][i], k);
    }
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, `rgb(${colour.top.map(Math.round)})`);
    g.addColorStop(1, `rgb(${colour.bot.map(Math.round)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  function drawStars() {
    const vis = STAR_VISIBILITY[cfg.group] || 0;
    if (!stars.length) return;
    ctx.fillStyle = "#fff";
    for (const s of stars) {
      ctx.globalAlpha = vis * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(time * s.sp + s.ph)));
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, 6.283);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawBody() {
    const vis = BODY_VISIBILITY[cfg.group] || 0;
    if (!vis) return;
    const { x, y } = bodyPosition();
    const r = Math.max(28, Math.min(52, w * 0.04));
    const glow = cfg.night ? "200,215,255" : "255,226,140";
    const g = ctx.createRadialGradient(x, y, r * 0.3, x, y, r * 4.2);
    g.addColorStop(0, `rgba(${glow},${0.55 * vis})`);
    g.addColorStop(1, `rgba(${glow},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r * 4.2, y - r * 4.2, r * 8.4, r * 8.4);
    ctx.globalAlpha = vis;
    ctx.fillStyle = cfg.night ? "#F3F6FF" : "#FFF0B8";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 6.283);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawClouds(dt) {
    for (const c of clouds) {
      c.x += c.v * dt * motion;
      if (c.x > w + 80) c.x = -380 * c.s;
      ctx.globalAlpha = c.a;
      for (const p of c.puffs) {
        const r = p.r * c.s;
        ctx.drawImage(puffSprite, c.x + p.dx * c.s - r, c.y + p.dy * c.s - r, r * 2, r * 2);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawMist(dt) {
    for (const b of bands) {
      b.x += b.v * dt * motion;
      if (b.x > w) b.x = -700;
      const g = ctx.createLinearGradient(b.x, 0, b.x + 700, 0);
      const tone = cfg.night ? "150,165,190" : "225,230,235";
      g.addColorStop(0, `rgba(${tone},0)`);
      g.addColorStop(0.5, `rgba(${tone},0.28)`);
      g.addColorStop(1, `rgba(${tone},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(b.x, b.y, 700, b.hh);
    }
  }

  function drawRain(dt) {
    if (!drops.length) return;
    ctx.strokeStyle = cfg.night ? "rgba(170,195,235,0.45)" : "rgba(200,220,245,0.55)";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (const d of drops) {
      d.y += d.v * dt;
      d.x -= d.v * dt * 0.18;
      if (d.y > h) { d.y = rand(-60, -10); d.x = rand(0, w + 120); }
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x + d.len * 0.18, d.y - d.len);
    }
    ctx.stroke();
  }

  function drawSnow(dt) {
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    for (const f of flakes) {
      f.y += f.v * dt * motion;
      f.ph += dt * motion;
      if (f.y > h + 6) { f.y = -6; f.x = rand(0, w); }
      ctx.beginPath();
      ctx.arc(f.x + Math.sin(f.ph) * f.amp, f.y, f.r, 0, 6.283);
      ctx.fill();
    }
  }

  function drawLightning(dt) {
    if (cfg.group !== "thunder" || !motion) return;
    if (flash <= 0 && Math.random() < dt * 0.22) flash = 1;
    if (flash > 0) {
      ctx.fillStyle = `rgba(235,240,255,${flash * 0.38})`;
      ctx.fillRect(0, 0, w, h);
      flash -= dt * 3.2;
      if (flash < 0.35 && flash > 0.3 && Math.random() < 0.3) flash = 0.9;   // a second flicker
    }
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt * motion;

    drawBackground(dt);
    drawStars();
    drawBody();
    drawMist(dt);
    drawClouds(dt);
    drawRain(dt);
    drawSnow(dt);
    drawLightning(dt);
    requestAnimationFrame(frame);
  }

  window.addEventListener("resize", resize);
  resize();
  requestAnimationFrame(frame);

  return {
    /** Tell the sky what the weather is. t = how far the sun / moon has travelled (0 to 1). */
    set(group, night, t) {
      cfg = { group, night, t };
      target = PALETTE[group][night ? "night" : "day"];
      build();
    },
  };
})();

/* ==========================================================================
   PART 3 - Dashboard logic
   ========================================================================== */
const $ = (id) => document.getElementById(id);

const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage may be blocked - that's fine */ }
  },
};

const KEYS = { unit: "skycanvas.unit", recent: "skycanvas.recent", last: "skycanvas.last" };
const state = { data: null, unit: store.get(KEYS.unit, "c") === "f" ? "f" : "c", query: null };

class ApiError extends Error {}

/* ---------- unit conversion (the server always sends metric) ---------- */
const toUnit = (c) => (state.unit === "c" ? c : (c * 9) / 5 + 32);
const fmtTemp = (c) => `${Math.round(toUnit(c))}\u00b0`;
const fmtWind = (ms) => (state.unit === "c" ? `${(ms * 3.6).toFixed(1)} km/h` : `${(ms * 2.23694).toFixed(1)} mph`);
const fmtVisibility = (km) => (state.unit === "c" ? `${km} km` : `${(km * 0.621371).toFixed(1)} mi`);

/* ---------- loading + errors ---------- */
function setLoading(on) {
  $("loader").hidden = !on;
  document.body.classList.toggle("loading", on);
}
function showError(message) {
  const box = $("errorBox");
  box.textContent = message;
  box.hidden = false;
}
function hideError() { $("errorBox").hidden = true; }

/* ---------- talking to our Flask backend ---------- */
async function loadWeather(query) {
  state.query = query;
  hideError();
  setLoading(true);

  const params = new URLSearchParams(query.type === "coords" ? { lat: query.lat, lon: query.lon } : { city: query.city });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);

  try {
    const response = await fetch(`/api/weather?${params}`, { signal: controller.signal });
    let body = null;
    try { body = await response.json(); } catch { /* not JSON */ }
    if (!response.ok) throw new ApiError((body && body.error) || "Something went wrong. Please try again.");
    if (!body || !body.current || !body.forecast) throw new ApiError("We received an unexpected answer. Please try again.");
    state.data = body;
    render();
    rememberCity(body.current);
  } catch (err) {
    if (err instanceof ApiError) showError(err.message);
    else if (err.name === "AbortError") showError("The request took too long. Please try again.");
    else showError("Can't connect to the server. Please check your internet connection and try again.");
  } finally {
    clearTimeout(timer);
    setLoading(false);
  }
}

/* ---------- rendering ---------- */
function render() {
  const { current: c, forecast: f } = state.data;
  $("dashboard").hidden = false;

  $("cityName").textContent = [c.city, c.region, c.country].filter(Boolean).join(", ");
  $("localTime").textContent = `Local time: ${c.local_time}`;
  $("heroIcon").innerHTML = weatherIcon(c.weather_id, c.icon);
  $("condition").textContent = c.description;
  $("vibe").textContent = vibeText(c);

  $("humidity").textContent = `${c.humidity}%`;
  $("pressure").textContent = `${c.pressure} hPa`;
  $("sunrise").textContent = c.sunrise;
  $("sunset").textContent = c.sunset;

  renderUnits();
  renderHourly(f.hourly);
  renderDaily(f.daily);
  renderSun(c);
}

/** Everything that changes when you switch between C and F. */
function renderUnits() {
  if (!state.data) return;
  const { current: c, forecast: f } = state.data;
  $("temp").textContent = fmtTemp(c.temp);
  $("feels").textContent = fmtTemp(c.feels_like);
  $("tmin").textContent = fmtTemp(c.temp_min);
  $("tmax").textContent = fmtTemp(c.temp_max);
  $("wind").textContent = fmtWind(c.wind_speed);
  $("visibility").textContent = fmtVisibility(c.visibility_km);
  renderHourly(f.hourly);
  renderDaily(f.daily);
}

function renderHourly(list) {
  $("hourly").innerHTML = list.map((h) => `
    <div class="hour">
      <span class="hour-time">${escapeHTML(h.time)}</span>
      <span class="hour-day">${escapeHTML(h.day)}</span>
      <span title="${escapeHTML(h.description)}">${weatherIcon(h.weather_id, h.icon)}</span>
      <span class="hour-temp">${fmtTemp(h.temp)}</span>
      <span class="pop">${DROP_ICON}${h.pop}%</span>
    </div>`).join("");
}

function renderDaily(list) {
  const lo = Math.min(...list.map((d) => d.temp_min));
  const hi = Math.max(...list.map((d) => d.temp_max));
  const span = Math.max(hi - lo, 1);

  $("daily").innerHTML = list.map((d) => {
    const left = ((d.temp_min - lo) / span) * 100;
    const width = Math.max(((d.temp_max - d.temp_min) / span) * 100, 6);
    return `
    <div class="day">
      <div class="day-name"><strong>${escapeHTML(d.label)}</strong><span>${escapeHTML(d.date)}</span></div>
      ${weatherIcon(d.weather_id, d.icon)}
      <div class="day-desc">${escapeHTML(d.description)}<small>${d.pop}% chance of rain</small></div>
      <div class="range">
        <b>${fmtTemp(d.temp_min)}</b>
        <div class="bar"><i style="left:${left.toFixed(1)}%;width:${width.toFixed(1)}%"></i></div>
        <b>${fmtTemp(d.temp_max)}</b>
      </div>
    </div>`;
  }).join("");
}

/** Sun path card + tell the sky where the sun / moon should be. */
function renderSun(c) {
  const now = c.timestamp, rise = c.sunrise_ts, set = c.sunset_ts;
  const night = String(c.icon).endsWith("n");
  const dayLength = set - rise;
  let t = 0.5, note = "";

  if (dayLength > 0) {
    if (now >= rise && now <= set) {
      t = (now - rise) / dayLength;
      const left = set - now;
      note = `Sunset in ${Math.floor(left / 3600)}h ${Math.floor((left % 3600) / 60)}m`;
    } else {
      // Night time: how far through the night are we?
      const nightLength = 86400 - dayLength;
      const sinceSunset = now >= set ? now - set : now - (set - 86400);
      t = Math.min(1, Math.max(0, sinceSunset / nightLength));
      const untilRise = now < rise ? rise - now : rise + 86400 - now;
      note = `Sunrise in ${Math.floor(untilRise / 3600)}h ${Math.floor((untilRise % 3600) / 60)}m`;
    }
  } else {
    note = "Sun times unavailable";
  }

  // Draw the little arc card (only the day arc; at night the dot rests at the horizon)
  const dayT = now >= rise && now <= set && dayLength > 0 ? t : (now > set ? 1 : 0);
  const angle = Math.PI * (1 - dayT);
  const x = 100 + 90 * Math.cos(angle), y = 100 - 90 * Math.sin(angle);
  $("sunDot").setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
  $("sunTrail").setAttribute("d", dayT > 0 ? `M10 100 A90 90 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}` : "");
  $("sunNote").textContent = note;

  Sky.set(weatherGroup(c.weather_id), night, t);
}

/** A short, friendly line that matches the weather. */
function vibeText(c) {
  const group = weatherGroup(c.weather_id);
  const night = String(c.icon).endsWith("n");
  switch (group) {
    case "thunder": return "Thunderstorms nearby. Better stay indoors.";
    case "rain": return "Rain is falling. Keep an umbrella handy.";
    case "drizzle": return "A light drizzle. A jacket will do.";
    case "snow": return "It's snowing. Bundle up warm.";
    case "mist": return "Low visibility. Take it slow if you're driving.";
    case "clouds": return "Overcast skies, calm and soft light.";
    case "partly": return night ? "A few clouds drifting past the moon." : "Sun and clouds sharing the sky.";
    default:
      if (night) return "A clear night. Great for stargazing.";
      return c.temp >= 32 ? "Hot and sunny. Stay hydrated." : "Clear skies. A lovely time to be outside.";
  }
}

/* ---------- recent searches ---------- */
function rememberCity(c) {
  const label = [c.city, c.country].filter(Boolean).join(", ");
  const entry = { label, q: label };
  const list = store.get(KEYS.recent, []).filter((e) => e.q.toLowerCase() !== entry.q.toLowerCase());
  list.unshift(entry);
  store.set(KEYS.recent, list.slice(0, 6));
  store.set(KEYS.last, entry.q);
  renderRecent();
}

function renderRecent() {
  const list = store.get(KEYS.recent, []);
  $("recentWrap").hidden = list.length === 0;
  $("recentList").innerHTML = list
    .map((e) => `<button type="button" class="chip" data-q="${escapeHTML(e.q)}">${escapeHTML(e.label)}</button>`)
    .join("");
}

/* ---------- events ---------- */
$("searchForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const city = $("cityInput").value.trim();
  if (!city) {
    showError("Please type a city name before searching.");
    $("cityInput").focus();
    return;
  }
  loadWeather({ type: "city", city });
});

$("recentList").addEventListener("click", (event) => {
  const chip = event.target.closest(".chip");
  if (!chip) return;
  $("cityInput").value = chip.dataset.q.split(",")[0];
  loadWeather({ type: "city", city: chip.dataset.q });
});

$("clearRecent").addEventListener("click", () => {
  store.set(KEYS.recent, []);
  renderRecent();
});

$("refreshBtn").addEventListener("click", () => {
  if (state.query) loadWeather(state.query);
  else loadWeather({ type: "city", city: document.body.dataset.defaultCity || "Bengaluru" });
});

$("locateBtn").addEventListener("click", () => {
  if (!navigator.geolocation) {
    showError("Your browser doesn't support location. Please search for a city instead.");
    return;
  }
  hideError();
  setLoading(true);
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      setLoading(false);
      loadWeather({ type: "coords", lat: pos.coords.latitude.toFixed(4), lon: pos.coords.longitude.toFixed(4) });
    },
    (err) => {
      setLoading(false);
      showError(err.code === 1
        ? "Location permission was denied. You can still search for any city."
        : "We couldn't find your location. Please search for a city instead.");
    },
    { timeout: 10000, maximumAge: 300000 }
  );
});

function setUnit(unit) {
  state.unit = unit;
  store.set(KEYS.unit, unit);
  $("unitC").classList.toggle("active", unit === "c");
  $("unitF").classList.toggle("active", unit === "f");
  $("unitC").setAttribute("aria-pressed", String(unit === "c"));
  $("unitF").setAttribute("aria-pressed", String(unit === "f"));
  renderUnits();
}
$("unitC").addEventListener("click", () => setUnit("c"));
$("unitF").addEventListener("click", () => setUnit("f"));

/* ---------- start-up ---------- */
setUnit(state.unit);
renderRecent();
const startCity = store.get(KEYS.last, null) || document.body.dataset.defaultCity || "Bengaluru";
loadWeather({ type: "city", city: startCity });

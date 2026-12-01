"use strict";
const A = JSON.parse(document.getElementById("atlasData").textContent);
const $ = (id) => document.getElementById(id);
const limit = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rad = Math.PI / 180,
  cosRef = Math.cos(26 * rad);
const km = (a, b) =>
  111.195 *
  Math.hypot((a[0] - b[0]) * Math.cos(((a[1] + b[1]) * rad) / 2), a[1] - b[1]);
const mod = (a, b) => ((a % b) + b) % b;
const dateText = (t) =>
  new Date(t).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
const stamp = (t) =>
  new Date(t).toISOString().replace("T", " ").slice(0, 16) + " UTC";
const num = (v, n = 1) =>
  v == null || !Number.isFinite(v) ? "—" : v.toFixed(n);
const here = (p) =>
  Math.abs(p[1]).toFixed(2) + "°N  " + Math.abs(p[0]).toFixed(2) + "°W";
function unpack(s) {
  const text = atob(s),
    bytes = Uint8Array.from(text, (c) => c.charCodeAt(0));
  return new Int16Array(bytes.buffer);
}
const T = A.terrain,
  M = A.model,
  S = A.sst;
T.z = unpack(T.z);
M.frames = M.frames.map((f) =>
  Object.fromEntries(Object.entries(f).map(([k, v]) => [k, unpack(v)])),
);
S.frames = S.frames.map(unpack);
const relief = new Image();
relief.src = "data:image/png;base64," + T.image;
const colors = {
  relief: ["#13304c", "#1b4b68", "#35848d", "#81bca6", "#d9dbc1"],
  water_temp: [
    "#37347d",
    "#305f9a",
    "#389898",
    "#8dc7aa",
    "#f0dc84",
    "#e59656",
    "#b74e4f",
  ],
  salinity: ["#512e75", "#6b59a0", "#638eb1", "#68bab2", "#b4dba3", "#f5edb5"],
  sst: ["#384a96", "#3989a3", "#83c9b4", "#eed78a", "#e59963", "#bf5357"],
  diff: ["#334a9d", "#73accc", "#edeed7", "#e5a377", "#ac474d"],
};
const fields = [
  ["relief", "Seafloor relief"],
  ["sst", "Surface temperature"],
  ["water_temp", "Ocean temperature"],
  ["salinity", "Ocean salinity"],
];
const overlayDefs = [
  ["rivers", "USGS river gauges", "river", "#23629c"],
  ["estuary", "GCOOS estuary sensor", "station", "#087366"],
  ["ports", "Port cargo · 2023", "port", "#905326"],
  ["flow", "Modeled currents", "flow", "#488a92"],
  ["stations", "Coastal stations", "station", "#087c70"],
  ["glider", "Stommel glider", "glider", "#7966ae"],
  ["storm", "Laura track", "storm", "#b05d32"],
  ["fish", "Fisheries survey · 2024", "fish", "#b18433"],
];
const pathIcons = {
  river: "M4 3c5 1 1 6 6 7s2 8 10 11M10 3c5 1 1 5 6 7s2 5 5 6",
  port: "M12 7v14m-7-8-2 1c1 5 4 7 9 7s8-2 9-7l-2-1M8 10h8m-4-3a2 2 0 1 0 0-4 2 2 0 0 0 0 4",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
  database:
    "M4 6c0-4 16-4 16 0s-16 4-16 0m0 0v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0",
  compass: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M16 8l-3 6-5 2 3-6z",
  layers: "M3 8l9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5",
  map: "M3 5l6-2 6 3 6-2v15l-6 2-6-3-6 2zM9 3v15m6-12v15",
  cube: "M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10",
  slice: "M2 15l6-7 5 5 7-8v14H2zM4 18h14",
  pin: "M12 22s7-7 7-13a7 7 0 0 0-14 0c0 6 7 13 7 13zm0-10a3 3 0 1 0 0-6 3 3 0 0 0 0 6",
  home: "M3 10l9-7 9 7M6 9v11h12V9",
  route:
    "M4 17c3-8 9 1 11-8m-9 9a2 2 0 1 1-4 0 2 2 0 0 1 4 0m13-12a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  play: "M7 4l13 8-13 8z",
  pause: "M8 5v14m8-14v14",
  refresh: "M20 10a8 8 0 1 0-1 7m1-13v6h-6",
  flow: "M2 7c5-5 8 5 14 0l4-3m-1 0h2v3M2 13c5-5 9 5 15 0M4 18c4-3 8 3 12 0",
  station: "M3 19h18M6 16h12l-2-5H8zM12 11V3m-3 4h6",
  glider: "M2 13l8-2 5-7 2 1-2 7 6 3-1 2-8-2-7 3z",
  storm:
    "M20 5c-5-2-11 1-12 5m-4 9c5 2 11-1 12-5m0-2a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  fish: "M3 12c5-7 11-6 15-1l4-3v8l-4-3c-4 5-10 6-15-1zm5-1h.1",
};
const icon = (n) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' +
  pathIcons[n] +
  '"/></svg>';
function icons() {
  document
    .querySelectorAll("[data-ico]")
    .forEach((e) => (e.innerHTML = icon(e.dataset.ico)));
}
const state = {
  mode: "coast",
  view: "map",
  field: "relief",
  over: { rivers: true, estuary: true, ports: true, flow: false, stations: false, glider: false, storm: false, fish: false },
  day: 3,
  depth: 0,
  compare: -1,
  center: [-89.6, 25.35],
  zoom: 1,
  angle: -0.36,
  pitch: 0.62,
  exag: 32,
  opacity: 0.24,
  selected: null,
  cut: [
    [-93.9, 29.2],
    [-90.1, 24.4],
  ],
  sectionField: "water_temp",
  sectionFrac: null,
  draw: 0,
  playing: false,
  tour: false,
  gliderSample: 0,
  season: "all",
  effort: false,
};
let dirty = true,
  picks = [],
  mapW = 0,
  mapH = 0,
  projScale = 1,
  mouseAt = null,
  lastFieldKey = "",
  fieldCanvas = null;
const update = () => {
  dirty = true;
};
function terrainZ(lon, lat) {
  const [west, south, east, north] = T.bounds;
  const x = Math.round(((lon - west) / (east - west)) * (T.w - 1)),
    y = Math.round(((north - lat) / (north - south)) * (T.h - 1));
  return x < 0 || x >= T.w || y < 0 || y >= T.h ? NaN : T.z[y * T.w + x];
}
function cell(grid, lon, lat) {
  const nx = grid.lon.length,
    ny = grid.lat.length,
    dx = (grid.lon[nx - 1] - grid.lon[0]) / (nx - 1),
    dy = (grid.lat[ny - 1] - grid.lat[0]) / (ny - 1);
  const x = Math.round((lon - grid.lon[0]) / dx),
    y = Math.round((lat - grid.lat[0]) / dy);
  return x < 0 || x >= nx || y < 0 || y >= ny ? -1 : y * nx + x;
}
function valueAt(f, lon, lat, z = state.depth, day = state.day) {
  if (f === "relief") return terrainZ(lon, lat);
  const grid = f === "sst" ? S : M,
    index = cell(grid, lon, lat);
  if (index < 0) return NaN;
  if (f === "sst") {
    const v = S.frames[day][index];
    return v === -32768 ? NaN : v * 0.01;
  }
  const raw = M.frames[day][f][index + z * M.lon.length * M.lat.length],
    p = M.packing[f];
  return raw === p[2] ? NaN : raw * p[0] + p[1];
}
function valueZ(f, lon, lat, depth, day = state.day) {
  let hi = M.depth.findIndex((z) => z >= depth);
  if (hi < 0) return NaN;
  const top = valueAt(f, lon, lat, hi, day);
  if (hi === 0 || M.depth[hi] === depth) return top;
  const bottom = valueAt(f, lon, lat, hi - 1, day);
  return lerp(
    bottom,
    top,
    (depth - M.depth[hi - 1]) / (M.depth[hi] - M.depth[hi - 1]),
  );
}
function bounds(f, diff = false) {
  if (diff) return f === "salinity" ? [-1, 1] : [-2, 2];
  return f === "salinity" ? [32, 37] : f === "sst" ? [26, 32] : [4, 32];
}
function rgb(h) {
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
}
function palette(f, v, diff = false) {
  const ramp = colors[diff ? "diff" : f],
    range = bounds(f, diff),
    n = limit((v - range[0]) / (range[1] - range[0]), 0, 1) * (ramp.length - 1),
    i = Math.floor(n),
    a = rgb(ramp[i]),
    b = rgb(ramp[Math.min(i + 1, ramp.length - 1)]);
  return a.map((x, k) => Math.round(lerp(x, b[k], n - i)));
}
function geoXY(p) {
  return [
    mapW / 2 + (p[0] - state.center[0]) * projScale * cosRef,
    mapH / 2 - (p[1] - state.center[1]) * projScale,
  ];
}
function inverse(x, y) {
  return [
    state.center[0] + (x - mapW / 2) / (projScale * cosRef),
    state.center[1] - (y - mapH / 2) / projScale,
  ];
}
function profileDay(p) {
  return p.time.slice(0, 10) === A.dates[state.day].slice(0, 10);
}
function currentProfile() {
  const day = A.glider.filter(profileDay);
  return day.reduce(
    (a, b) =>
      !a ||
      Math.abs(Date.parse(b.time) - Date.parse(A.dates[state.day])) <
        Math.abs(Date.parse(a.time) - Date.parse(A.dates[state.day]))
        ? b
        : a,
    null,
  );
}
const cities = [
  [-95.37, 29.8, "Houston"],
  [-90.07, 29.98, "New Orleans"],
  [-82.46, 27.95, "Tampa"],
  [-96.14, 19.18, "Veracruz"],
  [-89.62, 20.97, "Mérida"],
  [-82.37, 23.12, "Havana"],
  [-87.21, 30.43, "Pensacola"],
];
const regions = [
  [-98.2, 30.4, "T E X A S"],
  [-92.3, 30.9, "L O U I S I A N A"],
  [-83.1, 29.8, "F L O R I D A"],
  [-98.2, 23.2, "M É X I C O"],
  [-89.6, 19.7, "Y U C A T Á N"],
  [-80.0, 22.25, "C U B A"],
];
function cutGeometry() {
  const pts = state.cut,
    seg = [],
    sum = [0];
  for (let i = 1; i < pts.length; i++) {
    const len = km(pts[i - 1], pts[i]);
    seg.push(len);
    sum.push(sum[i - 1] + len);
  }
  const total = sum[sum.length - 1] || 0.001;
  return {
    total,
    at(frac) {
      const d = limit(frac, 0, 1) * total;
      let i = sum.findIndex((v, i) => i > 0 && v >= d);
      if (i < 1) i = pts.length - 1;
      const t = limit((d - sum[i - 1]) / (seg[i - 1] || 1), 0, 1);
      return [
        lerp(pts[i - 1][0], pts[i][0], t),
        lerp(pts[i - 1][1], pts[i][1], t),
      ];
    },
  };
}
function canvasSize(c, w, h) {
  const d = Math.min(devicePixelRatio || 1, 2);
  if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) {
    c.width = Math.round(w * d);
    c.height = Math.round(h * d);
  }
  const ctx = c.getContext("2d");
  ctx.setTransform(d, 0, 0, d, 0, 0);
  return ctx;
}
function displayFieldCanvas() {
  if (state.field === "relief") return null;
  const key = [state.field, state.day, state.depth, state.compare].join("/");
  if (fieldCanvas && lastFieldKey === key) return fieldCanvas;
  const grid = state.field === "sst" ? S : M,
    w = grid.lon.length,
    h = grid.lat.length,
    c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d"),
    im = ctx.createImageData(w, h),
    diff = state.compare >= 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const lon = grid.lon[x],
        lat = grid.lat[h - 1 - y];
      let v = valueAt(state.field, lon, lat);
      if (diff) v -= valueAt(state.field, lon, lat, state.depth, state.compare);
      if (!Number.isFinite(v)) continue;
      const j = (y * w + x) * 4;
      im.data.set([...palette(state.field, v, diff), 205], j);
    }
  ctx.putImageData(im, 0, 0);
  const dx = (grid.lon[w - 1] - grid.lon[0]) / (w - 1),
    dy = (grid.lat[h - 1] - grid.lat[0]) / (h - 1);
  fieldCanvas = {
    img: c,
    bounds: [
      grid.lon[0] - dx / 2,
      grid.lat[0] - dy / 2,
      grid.lon[w - 1] + dx / 2,
      grid.lat[h - 1] + dy / 2,
    ],
  };
  lastFieldKey = key;
  return fieldCanvas;
}
function drawGeoImage(ctx, img, b) {
  const a = geoXY([b[0], b[3]]),
    e = geoXY([b[2], b[1]]);
  ctx.drawImage(img, a[0], a[1], e[0] - a[0], e[1] - a[1]);
}

function fishVisible(p) {
  const early = +p.date.slice(5, 7) < 9;
  return (
    (state.season === "all" || (state.season === "summer" ? early : !early)) &&
    (!state.effort || (p.minutes === 30 && p.entries !== null))
  );
}

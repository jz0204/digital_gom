const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
let particles = [],
  previousTime = 0,
  secCache = null,
  secHover = null,
  cutFirst = null;
function coordinates(lon, lat, height = 0) {
  if (state.view !== "basin") return geoXY([lon, lat]);
  return basinVisible(lon, lat) ? project3(lon, lat, height) : [NaN, NaN];
}
function drawBase() {
  const v = $("viewport");
  mapW = v.clientWidth;
  mapH = v.clientHeight;
  projScale = Math.min(mapW / (18.6 * cosRef), mapH / 13.3) * state.zoom;
  const ctx = canvasSize($("map"), mapW, mapH);
  ctx.fillStyle = "#132f44";
  ctx.fillRect(0, 0, mapW, mapH);
  $("localCredit").hidden = true;
  $("fieldLegend").hidden = false;
  $("hydroLegend").hidden = true;
  $("three").style.display = state.view === "basin" ? "block" : "none";
  if (state.view === "basin") {
    const gradient = ctx.createLinearGradient(0, 0, 0, mapH);
    gradient.addColorStop(0, "#102536");
    gradient.addColorStop(1, "#204354");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, mapW, mapH);
    updateBasin();
  } else {
    if (relief.complete && relief.naturalWidth)
      drawGeoImage(ctx, relief, T.bounds);
    const field = displayFieldCanvas();
    if (field) {
      // The geographic field respects the endpoint's land mask. Clip shoreline pixels on the display.
      const mask = getMaskedField(field);
      drawGeoImage(ctx, mask, field.bounds);
    }
    if (coastal() && state.zoom > 2) drawNuecesHydro(ctx);
    drawGrid(ctx);
  }
  const pixelsPerKm = (state.view === "basin" ? camProjection.scale : projScale) / 111.195;
  const scaleKm = [1,2,5,10,25,50,100,250,500].filter((v) => v * pixelsPerKm <= (mapW < 650 ? 82 : 110)).at(-1) || 1;
  $("scale").textContent = scaleKm + " km";
  $("scale").style.width = Math.max(16, scaleKm * pixelsPerKm) + "px";
  if (state.view === "section") drawSection();
}
function drawNuecesHydro(ctx) {
  const [w,s,e,n] = sortedBounds(inverse(0,0),inverse(mapW,mapH));
  const b = C.hydro.topo.bounds;
  if (e < b[0] || w > b[2] || n < b[1] || s > b[3]) return;
  ctx.save();
  const opacity = coastalBackdrop ? limit((state.zoom-6)/5,0,.94) : 0;
  if (opacity) {
    ctx.globalAlpha = opacity;
    drawGeoImage(ctx,coastalBackdrop,b);
    ctx.globalAlpha = 1;
    $("localCredit").hidden = false;
    if (opacity > .6 && inArea({lon:state.center[0],lat:state.center[1]},b)) {
      $("fieldLegend").hidden = true;
      $("hydroLegend").hidden = false;
    }
  }
  ctx.fillStyle = opacity > .5 ? "#3e9eab40" : "#75b7b6";
  for (const polygon of C.hydro.bays) {
    ctx.beginPath();
    for (const ring of polygon) {
      ring.forEach((p,i) => { const [x,y] = geoXY(p); if (i) ctx.lineTo(x,y); else ctx.moveTo(x,y); });
      ctx.closePath();
    }
    ctx.fill("evenodd");
  }
  for (const segment of C.hydro.river) {
    const pts = segment.map(geoXY);
    line(ctx,pts,"#e4eedc",3);
    line(ctx,pts,"#357f99",1.6);
  }
  if (state.zoom >= 7 && opacity < .5) {
    ctx.font = "italic 12px Georgia, serif"; ctx.textAlign = "center";
    ctx.fillStyle = "#274f5c";
    for (const [x,y,name] of [[-97.369,27.868,"Nueces Bay"],[-97.255,27.77,"Corpus Christi Bay"]])
      ctx.fillText(name,...geoXY([x,y]));
  }
  ctx.restore();
}
let maskCache = {};
function getMaskedField(field) {
  if (maskCache.field === field) return maskCache.image;
  const c = document.createElement("canvas");
  c.width = 500;
  c.height = 360;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  g.drawImage(field.img, 0, 0, c.width, c.height);
  const im = g.getImageData(0, 0, c.width, c.height),
    b = field.bounds,
    d = state.field === "sst" ? 0 : M.depth[state.depth];
  for (let y = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++) {
      if (
        terrainZ(
          lerp(b[0], b[2], (x + 0.5) / c.width),
          lerp(b[3], b[1], (y + 0.5) / c.height),
        ) >= -d
      )
        im.data[(y * c.width + x) * 4 + 3] = 0;
    }
  g.putImageData(im, 0, 0);
  maskCache = { field, image: c };
  return c;
}
function drawGrid(ctx) {
  ctx.save();
  ctx.lineWidth = 0.6;
  ctx.strokeStyle = "#cce6e131";
  ctx.setLineDash([2, 5]);
  ctx.font = "9px ui-monospace, monospace";
  for (let lon = -105; lon <= -75; lon += 2) {
    const [x] = geoXY([lon, 25]);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, mapH);
    ctx.stroke();
  }
  for (let lat = 16; lat <= 34; lat += 2) {
    const [, y] = geoXY([-90, lat]);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(mapW, y);
    ctx.stroke();
    if (y > 80 && y < mapH - 95) {
      ctx.fillStyle = "#254652aa";
      ctx.fillRect(0, y - 9, 31, 13);
      ctx.fillStyle = "#ebf4ed";
      ctx.fillText(lat + "°N", 3, y + 1);
    }
  }
  ctx.restore();
}
function labels(ctx) {
  ctx.save();
  ctx.textAlign = "center";
  const label = (lon, lat, text, font, color, halo, oy = 0) => {
    const p = coordinates(
      lon,
      lat,
      state.view === "basin" ? Math.max(terrainZ(lon, lat), 0) + 8 : 0,
    );
    if (!Number.isFinite(p[0])) return;
    ctx.font = font;
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = halo;
    ctx.fillStyle = color;
    ctx.strokeText(text, p[0], p[1] + oy);
    ctx.fillText(text, p[0], p[1] + oy);
  };
  for (const [x, y, name] of regions)
    label(x, y, name, "600 10px Inter, sans-serif", "#58685d", "#d3d6bdc4");
  for (const [x, y, name] of cities) {
    if (state.view === "basin" && mapW < 650) continue;
    const p = coordinates(x, y, Math.max(terrainZ(x, y), 0) + 10);
    if (!Number.isFinite(p[0])) continue;
    ctx.fillStyle = "#52685f";
    ctx.beginPath();
    ctx.arc(p[0], p[1], 1.9, 0, 7);
    ctx.fill();
    label(x, y, name, "10px Inter, sans-serif", "#374a48", "#dae0cdda", 13);
  }
  if (state.view !== "basin") {
    label(
      -88.85,
      25.6,
      "Gulf of Mexico",
      "italic " + (mapW < 620 ? 23 : 33) + "px Georgia, serif",
      "#cadbd2b8",
      "#10314955",
    );
    if (mapW > 580) {
      label(
        -91.8,
        23.75,
        "SIGSBEE DEEP",
        "9px ui-monospace, monospace",
        "#b5d3d1aa",
        "#13344688",
      );
      label(
        -86.5,
        23.4,
        "Campeche Bank",
        "italic 12px Georgia,serif",
        "#cce4d6",
        "#23464a88",
      );
    }
  }
  ctx.restore();
}
function line(ctx, points, color, width = 2, dash = []) {
  if (!points.length) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.beginPath();
  let pen = false;
  for (const p of points) {
    if (!Number.isFinite(p[0] + p[1])) {
      pen = false;
      continue;
    }
    if (pen) ctx.lineTo(p[0], p[1]);
    else ctx.moveTo(p[0], p[1]);
    pen = true;
  }
  ctx.stroke();
  ctx.restore();
}
function point(ctx, p, type, index, color, size, shape = "circle") {
  if (!Number.isFinite(p[0] + p[1])) return;
  if (p[0] < -8 || p[0] > mapW + 8 || p[1] < -8 || p[1] > mapH + 8) return;
  const sel = state.selected?.type === type && state.selected.index === index;
  if (sel) {
    ctx.beginPath();
    ctx.arc(p[0], p[1], size + 6, 0, Math.PI * 2);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.beginPath();
  if (shape === "square")
    ctx.rect(p[0] - size, p[1] - size, size * 2, size * 2);
  else if (shape === "triangle") {
    ctx.moveTo(p[0], p[1] - size - 1);
    ctx.lineTo(p[0] + size, p[1] + size);
    ctx.lineTo(p[0] - size, p[1] + size);
    ctx.closePath();
  } else if (shape === "diamond") {
    ctx.moveTo(p[0], p[1] - size - 1);
    ctx.lineTo(p[0] + size + 1, p[1]);
    ctx.lineTo(p[0], p[1] + size + 1);
    ctx.lineTo(p[0] - size - 1, p[1]);
    ctx.closePath();
  } else ctx.arc(p[0], p[1], size, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = "#f7faf1";
  ctx.lineWidth = size < 3 ? 0.5 : 1.5;
  ctx.stroke();
  picks.push({ x: p[0], y: p[1], type, index });
}
function drawMarks(time) {
  const ctx = canvasSize($("marks"), mapW, mapH);
  ctx.clearRect(0, 0, mapW, mapH);
  picks = [];
  if (state.over.flow && state.mode === "replay") drawFlow(ctx, time);
  labels(ctx);
  if (state.over.fish)
    A.fish.forEach((p, i) => {
      if (fishVisible(p))
        point(ctx, coordinates(p.lon, p.lat, 0), "fish", i, "#c59439", 2.3);
    });
  function coastalPoint(feature, type, index, color, shape) {
    const p = coordinates(feature.lon, feature.lat, Math.max(0, terrainZ(feature.lon, feature.lat)) + 5);
    point(ctx, p, type, index, color, 5, shape);
    if (state.zoom < 6 || !Number.isFinite(p[0])) return;
    const label = feature === nueces ? "Nueces River near Mathis" : feature === corpus ? "Port of Corpus Christi" : feature.name.split(",")[0];
    ctx.save();
    ctx.font = "600 11px Inter, sans-serif";
    ctx.textAlign = type === "estuary" ? "right" : "left";
    const x = p[0] + (type === "estuary" ? -8 : 8), y = p[1] + (type === "estuary" ? -5 : 4);
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#f3f5e8";
    ctx.strokeText(label,x,y);
    ctx.fillStyle = "#163c45";
    ctx.fillText(label,x,y);
    ctx.restore();
  }
  if (state.over.ports) C.ports.items.forEach((p,i) => coastalPoint(p,"port",i,"#905326","diamond"));
  if (state.over.rivers) C.gauges.forEach((p,i) => coastalPoint(p,"gauge",i,"#23629c","triangle"));
  if (state.over.estuary) coastalPoint(C.estuary,"estuary",0,"#087366","square");
  if (state.over.storm && state.mode === "replay") {
    const when = Date.parse(A.dates[state.day]),
      track = A.storm.filter(
        (p) =>
          state.view !== "basin" ||
          (p[1] >= meshBounds[0] &&
            p[1] <= meshBounds[2] &&
            p[2] >= meshBounds[1] &&
            p[2] <= meshBounds[3]),
      ),
      all = track.map((p) => coordinates(p[1], p[2], 0)),
      past = track.filter((p) => Date.parse(p[0]) <= when);
    line(ctx, all, "#653f34aa", 2, [4, 5]);
    line(ctx, all.slice(0, past.length), "#f7a757", 3);
    track.forEach((p, i) => {
      if (Date.parse(p[0]) <= when)
        point(
          ctx,
          all[i],
          "storm",
          A.storm.indexOf(p),
          "#ba582d",
          i === past.length - 1 ? 5 : 2.5,
        );
    });
  }
  if (state.over.stations)
    A.stations.forEach((p, i) => {
      if (state.mode === "latest" || p.history.length)
        point(
          ctx,
          coordinates(p.lon, p.lat, 8),
          "station",
          i,
          "#117e70",
          4.6,
          "square",
        );
    });
  if (state.over.glider && state.mode === "replay") {
    const profiles = A.glider.filter(profileDay),
      chosen =
        state.selected?.type === "glider"
          ? A.glider[state.selected.index]
          : currentProfile();
    line(
      ctx,
      A.glider.map((p) => coordinates(p.lon, p.lat, 0)),
      "#c8b4f5",
      1.5,
      [3, 3],
    );
    profiles.forEach((p) =>
      point(
        ctx,
        coordinates(p.lon, p.lat, 0),
        "glider",
        A.glider.indexOf(p),
        "#8968ca",
        2.6,
      ),
    );
    if (
      chosen &&
      (state.view !== "basin" || basinVisible(chosen.lon, chosen.lat))
    ) {
      point(
        ctx,
        coordinates(chosen.lon, chosen.lat, 0),
        "glider",
        A.glider.indexOf(chosen),
        "#7857b8",
        5,
        "diamond",
      );
      if (state.view === "basin" && state.selected?.type === "glider") {
        const sample =
            chosen.samples[
              Math.min(state.gliderSample, chosen.samples.length - 1)
            ],
          dot = coordinates(chosen.lon, chosen.lat, -sample[0]);
        ctx.beginPath();
        ctx.arc(dot[0], dot[1], 4.5, 0, 7);
        ctx.fillStyle = "#fff8be";
        ctx.fill();
      }
      if (state.view === "basin") {
        const base = coordinates(chosen.lon, chosen.lat, 0),
          end = coordinates(chosen.lon, chosen.lat, -chosen.samples.at(-1)[0]);
        line(ctx, [base, end], "#e2ccff", 2);
        chosen.samples
          .filter((_, i) => i % 14 === 0)
          .forEach((s) => {
            const p = coordinates(chosen.lon, chosen.lat, -s[0]);
            ctx.fillStyle =
              s[1] === null
                ? "#eee"
                : "rgb(" + palette("water_temp", s[1]) + ")";
            ctx.fillRect(p[0] - 2, p[1] - 2, 4, 4);
          });
      }
    }
  }
  if (state.view === "section" || (state.view === "basin" && cutOpen)) {
    const pts = state.cut.map((p) => coordinates(...p, 0));
    line(ctx, pts, "#173641", 4.5);
    line(ctx, pts, "#fff5bc", 2, [5, 4]);
    [pts[0], pts.at(-1)].forEach((p, i) => {
      ctx.fillStyle = "#153e44";
      ctx.fillRect(p[0] - 8, p[1] - 8, 16, 16);
      ctx.fillStyle = "white";
      ctx.textAlign = "center";
      ctx.font = "bold 10px Inter,sans-serif";
      ctx.fillText(i ? "B" : "A", p[0], p[1] + 3);
    });
    if (state.sectionFrac !== null) {
      const pos = coordinates(...cutGeometry().at(state.sectionFrac), 0);
      ctx.beginPath();
      ctx.arc(pos[0], pos[1], 5, 0, 7);
      ctx.fillStyle = "white";
      ctx.fill();
    }
    if (cutFirst) {
      const p = coordinates(...cutFirst, 0);
      ctx.fillStyle = "#ffd080";
      ctx.beginPath();
      ctx.arc(p[0], p[1], 5, 0, 7);
      ctx.fill();
    }
  }
  if (state.selected?.type === "grid") {
    const p = coordinates(...state.selected.pos, 0);
    line(
      ctx,
      [
        [p[0] - 7, p[1]],
        [p[0] + 7, p[1]],
      ],
      "#fff",
      2,
    );
    line(
      ctx,
      [
        [p[0], p[1] - 7],
        [p[0], p[1] + 7],
      ],
      "#fff",
      2,
    );
  }
  if (state.view !== "basin") drawQueryArea(ctx);
  if (state.view !== "basin") {
    const x = mapW - 34,
      y = 23;
    ctx.fillStyle = "#163b4c";
    ctx.strokeStyle = "#e4ecdc";
    ctx.lineWidth = 2;
    ctx.font = "bold 10px Inter,sans-serif";
    ctx.textAlign = "center";
    ctx.strokeText("N", x, y);
    ctx.fillText("N", x, y);
    ctx.beginPath();
    ctx.moveTo(x, y + 3);
    ctx.lineTo(x - 4, y + 16);
    ctx.lineTo(x, y + 13);
    ctx.lineTo(x + 4, y + 16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}
function drawFlow(ctx, time) {
  const count = mapW < 650 ? 190 : 430;
  const reset = (p) => {
    p.x = -98 + Math.random() * 18;
    p.y = 19 + Math.random() * 11.5;
    p.age = Math.random() * 5;
    p.trail = [];
  };
  if (particles.length !== count) {
    particles = Array.from({ length: count }, () => {
      const p = {};
      reset(p);
      return p;
    });
  }
  if (reduced) {
    for (let y = 19.2; y < 30.5; y += 0.8)
      for (let x = -97.7; x < -80; x += 0.9) {
        const u = valueAt("water_u", x, y),
          v = valueAt("water_v", x, y);
        if (Number.isFinite(u + v) && terrainZ(x, y) < -M.depth[state.depth])
          line(
            ctx,
            [
              coordinates(x, y, -M.depth[state.depth]),
              coordinates(
                x + (u * 0.38) / cosRef,
                y + v * 0.38,
                -M.depth[state.depth],
              ),
            ],
            "#d2f4e4aa",
            1.2,
          );
      }
    return;
  }
  const dt = reduced ? 0.035 : limit((time - previousTime) / 1000, 0.001, 0.1);
  for (const p of particles) {
    const u = valueAt("water_u", p.x, p.y),
      v = valueAt("water_v", p.x, p.y);
    if (
      !Number.isFinite(u + v) ||
      terrainZ(p.x, p.y) >= -M.depth[state.depth] ||
      p.age > 5.2
    ) {
      reset(p);
      continue;
    }
    p.trail.push([p.x, p.y]);
    if (p.trail.length > 11) p.trail.shift();
    p.x += (u * dt * 0.48) / cosRef;
    p.y += v * dt * 0.48;
    p.age += dt;
    const height = -M.depth[state.depth],
      pts = p.trail.map((q) => coordinates(...q, height));
    if (pts.length > 1)
      line(
        ctx,
        pts,
        "rgba(201,248,235," + Math.min(0.69, p.age * 0.6) + ")",
        1,
      );
  }
}
function sectionProfiles(pts) {
  const matches = [];
  for (const profile of A.glider.filter(profileDay)) {
    let nearest = 0, distance = Infinity;
    pts.forEach((q,i) => {
      const d = km(q,[profile.lon,profile.lat]);
      if (d < distance) { nearest = i; distance = d; }
    });
    if (distance <= 25) matches.push({profile,nearest,distance});
  }
  return matches;
}
function drawSection() {
  const c = $("curtain"),
    w = c.clientWidth,
    h = c.clientHeight;
  if (w < 50 || h < 40) return;
  const ctx = canvasSize(c, w, h),
    g = cutGeometry(),
    key = JSON.stringify([state.cut, state.sectionField, state.day]);
  if (!secCache || key !== secCache.key)
    secCache = { key, ...curtainTexture(g, 170, 110) };
  const l = 40,
    t = 7,
    r = w - 8,
    b = h - 17,
    pw = r - l,
    ph = b - t;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#273f47";
  ctx.fillRect(l, t, pw, ph);
  ctx.drawImage(secCache.img, l, t, pw, ph);
  // Place real observations only within the selected day and 25 km of the sampled transect.
  const pts = secCache.coords;
  for (const {profile:p,nearest} of sectionProfiles(pts)) {
    const x = l + (nearest / (pts.length - 1)) * pw;
    p.samples
      .filter((_, i) => i % 5 === 0)
      .forEach((s) => {
        const val = s[state.sectionField === "water_temp" ? 1 : 2];
        if (val === null || s[0] > secCache.max) return;
        const y = t + (s[0] / secCache.max) * ph;
        ctx.fillStyle = "rgb(" + palette(state.sectionField, val) + ")";
        ctx.strokeStyle = "#382746";
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, 7);
        ctx.fill();
        ctx.stroke();
      });
  }
  ctx.font = "9px ui-monospace,monospace";
  ctx.textAlign = "right";
  ctx.fillStyle = "#496266";
  [0, 0.5, 1].forEach((f) =>
    ctx.fillText(
      Math.round(f * secCache.max) + " m",
      l - 4,
      t + f * ph + (f === 0 ? 6 : 0),
    ),
  );
  ctx.textAlign = "left";
  ctx.fillText("A · 0 km", l, h - 3);
  ctx.textAlign = "right";
  ctx.fillText("B · " + Math.round(g.total) + " km", r, h - 3);
  if (state.sectionFrac !== null) {
    const x = l + state.sectionFrac * pw;
    line(
      ctx,
      [
        [x, t],
        [x, b],
      ],
      "white",
      1.2,
      [3, 2],
    );
  }
  $("sectionInfo").textContent = Math.round(g.total) + " km · HYCOM";
  if (secHover && state.sectionFrac !== null) {
    const p = g.at(state.sectionFrac),
      v =
        secHover.z <= -terrainZ(...p)
          ? valueZ(state.sectionField, ...p, secHover.z)
          : NaN;
    $("sectionRead").textContent =
      Math.round(g.total * state.sectionFrac) +
      " km · " +
      Math.round(secHover.z) +
      " m · " +
      num(v, 2) +
      (state.sectionField === "water_temp" ? " °C" : " PSU") +
      " · " +
      here(p);
  } else
    $("sectionRead").textContent =
      "Outlined points: same-day glider samples within 25 km. Gray: no model value.";
}
function animation(time) {
  if (mapW === 0 || dirty) {
    drawBase();
    drawMarks(time);
    dirty = false;
    previousTime = time;
  } else if (
    !reduced &&
    state.over.flow &&
    state.mode === "replay" &&
    time - previousTime > 42 &&
    !document.hidden
  ) {
    drawMarks(time);
    previousTime = time;
  }
  requestAnimationFrame(animation);
}

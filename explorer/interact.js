async function refreshStations() {
  const seq = ++loadSeq;
  const feeds = [...A.stations, ...C.gauges];
  $("refresh").disabled = true;
  fetchMessage = "Contacting observation providers…";
  sync();
  const results = await Promise.allSettled(
    feeds.map(async (s) => {
      let recent;
      const relay = document.querySelector('meta[name="gulf-sensor-relay"]');
      if (relay) {
        const response = await fetch(
          relay.content + "?id=" + encodeURIComponent(s.id),
          { signal: AbortSignal.timeout(16000) },
        );
        if (!response.ok) throw Error(response.status);
        const data = await response.json();
        if (data.id !== s.id || !Array.isArray(data.rows))
          throw Error("Invalid station response");
        recent = data.rows;
      } else if (s.id.startsWith("USGS-")) {
        const start = new Date(Date.now() - 2 * 86400000).toISOString().slice(0,10) + "T00:00:00Z";
        const params = new URLSearchParams({f:"json",monitoring_location_id:s.id,parameter_code:"00060",
          statistic_id:"00011",time:start+"/..",limit:"2000"});
        const r = await fetch("https://api.waterdata.usgs.gov/ogcapi/v0/collections/continuous/items?" + params,
          {signal:AbortSignal.timeout(12000)});
        if (!r.ok) throw Error(r.status);
        const d = await r.json();
        recent = d.features.map(f=>f.properties)
          .filter(p=>p.monitoring_location_id === s.id && p.unit_of_measure === "ft^3/s" && p.value != null && Number.isFinite(+p.value))
          .map(p=>[new Date(p.time).toISOString().replace(".000Z","Z"), +p.value, p.approval_status,(p.qualifier || []).join(", ")]);
      } else if (s.id === "CBI_042") {
        const start = new Date(Date.now() - 7 * 86400000)
          .toISOString()
          .slice(0, 10);
        const u =
          "https://erddap.gcoos.org/erddap/tabledap/CBI_042.json?time,sea_surface_temperature_1,sea_surface_temp_qc_1_agg&time%3E=" +
          start +
          "T00:00:00Z";
        const r = await fetch(u, { signal: AbortSignal.timeout(10000) });
        if (!r.ok) throw Error(r.status);
        const d = await r.json();
        recent = d.table.rows
          .filter((v) => Number.isFinite(v[1]) && v[2] === 1)
          .map((v) => [v[0], v[1], "pass"]);
      } else {
        const params = new URLSearchParams({
          station: s.id,
          datum: "MLLW",
          time_zone: "gmt",
          units: "metric",
          format: "json",
          product: "water_level",
          date: "recent",
        });
        const r = await fetch(
          "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?" + params,
          { signal: AbortSignal.timeout(10000) },
        );
        if (!r.ok) throw Error(r.status);
        const d = await r.json();
        recent = (d.data || [])
          .filter((x) => x.v !== "" && Number.isFinite(+x.v))
          .map((x) => [x.t.replace(" ", "T") + ":00Z", +x.v, x.q || ""]);
      }
      if (!recent.length) throw Error("Empty observations");
      recent.sort((a, b) => a[0].localeCompare(b[0]));
      if (
        seq === loadSeq &&
        (!s.recent?.length || recent.at(-1)[0] >= s.recent.at(-1)[0])
      ) {
        s.recent = recent;
        s.feedState = "Provider feed";
      }
    }),
  );
  if (seq !== loadSeq) return;
  results.forEach((r, i) => {
    if (r.status === "rejected") feeds[i].feedState = "Cached reading";
  });
  const ok = results.filter((r) => r.status === "fulfilled").length;
  fetchMessage =
    ok +
    " of " +
    feeds.length +
    " feeds reached. " +
    (ok < results.length
      ? "Saved readings shown where available."
      : "Select a station for its observation time.");
  $("refresh").disabled = false;
  sync();
  if ($("dataDialog").open) refreshQuery();
}
function exportView() {
  drawBase();
  drawMarks(performance.now());
  const section = state.view === "section",
    out = document.createElement("canvas"),
    factor = 2,
    pad = 20,
    head = 57,
    foot = 58,
    extra = section ? $("curtain").clientHeight + 24 : 0;
  out.width = mapW * factor;
  out.height = (mapH + head + foot + extra) * factor;
  const c = out.getContext("2d");
  c.scale(factor, factor);
  c.fillStyle = "#f8faf5";
  c.fillRect(0, 0, mapW, out.height / factor);
  c.fillStyle = "#123542";
  c.font = "600 19px Inter, sans-serif";
  c.fillText("Gulf Explorer", pad, 25);
  c.font = "11px Inter, sans-serif";
  c.fillText(
    (replay()
      ? dateText(A.dates[state.day]) + " · 12:00 UTC"
      : coastal() ? "June 2023 sensors / calendar-year 2023 port cargo" : "Latest coastal observations") +
      "  /  " +
      visibleField() +
      "  /  " +
      state.view,
    pad,
    44,
  );
  c.drawImage($("map"), 0, head, mapW, mapH);
  if (state.view === "basin" && engine) {
    engine.renderer.render(engine.scene, engine.camera);
    c.drawImage(engine.renderer.domElement, 0, head, mapW, mapH);
  }
  c.drawImage($("marks"), 0, head, mapW, mapH);
  let y = head + mapH;
  if (section) {
    c.fillStyle = "#173b46";
    c.font = "12px Inter,sans-serif";
    c.fillText(
      "HYCOM " +
        (state.sectionField === "water_temp"
          ? "temperature (°C)"
          : "salinity (PSU)") +
        " · A–B section",
      pad,
      y + 16,
    );
    c.drawImage($("curtain"), 0, y + 20, mapW, extra - 24);
    y += extra;
  }
  const f = state.field,
    range = bounds(f, state.compare >= 0),
    stops = state.compare >= 0 ? colors.diff : colors[f],
    gradient = c.createLinearGradient(pad, 0, pad + 110, 0);
  stops.forEach((color, i) =>
    gradient.addColorStop(i / (stops.length - 1), color),
  );
  c.fillStyle = gradient;
  c.fillRect(pad, y + 12, 110, 7);
  if (!$("hydroLegend").hidden) {
    c.fillStyle = "#357f99";
    c.fillRect(pad,y+12,110,7);
  }
  c.font = "10px Inter,sans-serif";
  c.fillStyle = "#21464d";
  c.fillText(
    !$("hydroLegend").hidden ? "Nueces River mainstem" : f === "relief"
      ? "4,500+ to 0 m"
      : range.join(" to ") + (f === "salinity" ? " PSU" : " °C"),
    pad,
    y + 33,
  );
  c.fillText(
    (state.view === "basin" ? state.exag + "× vertical scale · " : "") +
      (replay()
        ? "NOAA ETOPO1 / OISST / CO-OPS / NHC · HYCOM · IOOS"
        : coastal() ? ($("localCredit").hidden ? "NOAA ETOPO1" : "USGS The National Map / NLDI · Census TIGERweb") + " · USGS · GCOOS · USACE" : "NOAA ETOPO1 / CO-OPS · USGS · GCOOS"),
    pad + 125,
    y + 18,
  );
  if (section || (state.view === "basin" && cutOpen)) {
    const range = bounds(state.sectionField),
      g = c.createLinearGradient(pad, 0, pad + 110, 0);
    colors[state.sectionField].forEach((col, i, all) =>
      g.addColorStop(i / (all.length - 1), col),
    );
    c.fillStyle = g;
    c.fillRect(pad, y + 40, 110, 5);
    c.fillStyle = "#21464d";
    c.fillText(
      "Section: " +
        range.join("–") +
        (state.sectionField === "water_temp" ? " °C" : " PSU"),
      pad + 125,
      y + 46,
    );
  }
  if (state.over.fish)
    c.fillText("Gold markers: SEAMAP survey, 2024", pad + 125, y + 35);
  out.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download =
      "gulf-explorer-" +
      state.view +
      "-" +
      (replay() ? A.dates[state.day].slice(0, 10) : coastal() ? "2023-06" : "stations") +
      ".png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }, "image/png");
}
function changeZoom(scale, anchor = null) {
  const old = state.zoom,
    zoom = limit(old * scale, 0.7, coastal() ? 24 : 10);
  if (anchor && state.view !== "basin") {
    const f = old / zoom;
    state.center = state.center.map((c, i) => anchor[i] + (c - anchor[i]) * f);
  }
  state.zoom = zoom;
  clampCamera();
  update();
}
function clampCamera() {
  state.center = [
    limit(state.center[0], -102, -76),
    limit(state.center[1], 16, 34),
  ];
}
let gesture = null,
  pointers = new Map(),
  pinchDist = null;
function position(e) {
  const r = $("viewport").getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}
function surfacePoint(x, y) {
  if (state.view !== "basin") return inverse(x, y);
  const c = camProjection;
  if (!c) return null;
  const sx = (x - mapW / 2) / c.scale,
    sy = (mapH / 2 - y) / c.scale;
  const start = c.target.map((v, i) => v + sx * c.right[i] + sy * c.up[i]),
    t = -start[1] / c.eye[1];
  return [
    globeOrigin[0] + (start[0] + t * c.eye[0]) / cosRef,
    globeOrigin[1] - start[2] - t * c.eye[2],
  ];
}
function clickMap(x, y) {
  let p = surfacePoint(x, y);
  if (!p) return;
  if (areaDrawing) { chooseAreaPoint(p); return; }
  if ($("dataDialog").open) closeData(false);
  if (!$("sidebar").hidden) setLayers(false);
  if (state.draw) {
    if (state.draw === 1) {
      cutFirst = p;
      state.draw = 2;
      sync();
    } else {
      if (km(cutFirst, p) < 2) return;
      state.cut = [cutFirst, p];
      cutFirst = null;
      state.draw = 0;
      state.sectionFrac = null;
      secHover = null;
      sync();
    }
    return;
  }
  let pick = null,
    dist = 13;
  for (const q of picks) {
    const d = Math.hypot(q.x - x, q.y - y);
    if (d <= dist) {
      dist = d;
      pick = q;
    }
  }
  if (pick) selectFeature(pick.type, pick.index);
  else {
    if (state.view === "basin" && engine) p = terrainHit(x, y);
    if (
      p &&
      Number.isFinite(terrainZ(...p)) &&
      (state.view !== "basin" || basinVisible(...p))
    )
      selectFeature("grid", 0, p);
  }
}
function startGesture(e) {
  if (
    e.target.closest(
      "button,select,#inspector,.views,.legend,.map-message,#sectionTools",
    )
  )
    return;
  const v = $("viewport"),
    p = position(e);
  v.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, p);
  if (pointers.size === 1)
    gesture = { start: p, last: p, drag: false, shift: e.shiftKey };
  if (pointers.size === 2) {
    const [a, b] = pointers.values();
    pinchDist = Math.hypot(a[0] - b[0], a[1] - b[1]);
    gesture.drag = true;
  }
}
function moveGesture(e) {
  const [x, y] = position(e),
    p = surfacePoint(x, y);
  if (p) $("coord").textContent = here(p);
  if (areaDrawing && areaAnchor) { areaPointer = p; update(); }
  if (!pointers.has(e.pointerId) || !gesture) return;
  pointers.set(e.pointerId, [x, y]);
  if (pointers.size === 2) {
    const [a, b] = pointers.values(),
      d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinchDist > 0) changeZoom(d / pinchDist);
    pinchDist = d;
    return;
  }
  const dx = x - gesture.last[0],
    dy = y - gesture.last[1];
  gesture.last = [x, y];
  if (Math.hypot(x - gesture.start[0], y - gesture.start[1]) > 3)
    gesture.drag = true;
  if (!gesture.drag) return;
  if (state.view === "basin" && !gesture.shift) {
    state.angle -= dx * 0.009;
    state.pitch = limit(state.pitch + dy * 0.007, 0.19, 1.52);
  } else {
    state.center[0] -= dx / (projScale * cosRef);
    state.center[1] += dy / projScale;
    clampCamera();
  }
  update();
}
function finishGesture(e, cancel = false) {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (!pointers.size && gesture && !gesture.drag && !cancel)
    clickMap(...position(e));
  if (!pointers.size) {
    gesture = null;
    pinchDist = null;
  } else if (gesture) {
    gesture.last = [...pointers.values()][0];
    gesture.drag = true;
  }
}
function curtainMove(e) {
  const box = $("curtain").getBoundingClientRect();
  state.sectionFrac = limit(
    (e.clientX - box.left - 40) / (box.width - 48),
    0,
    1,
  );
  secHover = {
    z:
      limit((e.clientY - box.top - 7) / (box.height - 24), 0, 1) *
      (secCache?.max || 1000),
  };
  update();
}
function wire() {
  fieldContainer.onclick = (e) => {
    const b = e.target.closest("[data-field]");
    if (!b) return;
    endTour();
    state.field = b.dataset.field;
    if (state.field === "relief") state.compare = -1;
    if (state.field === "sst") state.depth = 0;
    sync();
  };
  document.querySelectorAll("[data-view]").forEach(
    (b) =>
      (b.onclick = () => {
        endTour();
        setView(b.dataset.view);
      }),
  );
  overlayDefs.forEach(
    ([k]) =>
      ($("ov-" + k).onchange = (e) => activateOverlay(k, e.target.checked)),
  );
  const setFish = () => {
    state.season = $("season").value;
    state.effort = $("effort").checked;
    if (
      state.selected?.type === "fish" &&
      !fishVisible(A.fish[state.selected.index])
    )
      state.selected = null;
    sync();
  };
  $("season").onchange = setFish;
  $("effort").onchange = setFish;
  $("sourcesBtn").onclick = sources;
  $("notesNav").onclick = notes;
  $("features").onclick = browse;
  $("mode").onchange = (e) => setMode(e.target.value);
  $("closeDialog").onclick = () => $("dialog").close();
  $("dialog").onclose = () => {
    if (document.activeElement === document.body) $("layerBtn").focus({preventScroll:true});
  };
  $("dialog").onclick = (e) => {
    if (e.target === $("dialog") && e.clientX !== 0) {
      const r = $("dialog").getBoundingClientRect();
      if (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      )
        $("dialog").close();
    }
  };
  $("layerBtn").onclick = () => setLayers($("sidebar").hidden,true);
  $("closeLayers").onclick = () => setLayers(false,true);
  $("focusCoast").onclick = () => {
    if (state.selected?.type === "case") {
      state.selected = null; resetCam(); sync();
    } else focusNueces();
  };
  $("closeInspect").onclick = () => {
    state.selected = null;
    sync();
    $("viewport").focus({preventScroll:true});
  };
  $("depth").oninput = (e) => {
    state.depth = +e.target.value;
    particles = [];
    sync();
  };
  $("exag").oninput = (e) => {
    state.exag = +e.target.value;
    sync();
  };
  $("opacity").oninput = (e) => {
    state.opacity = +e.target.value / 100;
    sync();
  };
  $("compare").onchange = (e) => {
    state.compare = +e.target.value;
    sync();
  };
  $("time").oninput = (e) => setDay(+e.target.value);
  $("dates").onclick = (e) => {
    if (e.target.dataset.day != null) setDay(+e.target.dataset.day);
  };
  $("play").onclick = play;
  $("guided").onclick = guide;
  $("refresh").onclick = refreshStations;
  $("drawCut").onclick = () => {
    state.draw = state.draw ? 0 : 1;
    cutFirst = null;
    sync();
  };
  $("gliderCut").onclick = () => followGlider();
  $("editCut").onclick = () => {
    setView("section");
    state.draw = 1;
    sync();
  };
  $("basinCut").onclick = () => {
    cutOpen = !cutOpen;
    sync();
  };
  $("sectionField").onchange = (e) => {
    state.sectionField = e.target.value;
    sync();
  };
  $("zoomIn").onclick = () => changeZoom(1.32);
  $("zoomOut").onclick = () => changeZoom(1 / 1.32);
  $("home").onclick = resetCam;
  $("exportMap").onclick = exportView;
  const viewport = $("viewport");
  viewport.onpointerdown = startGesture;
  viewport.onpointermove = moveGesture;
  viewport.onpointerup = (e) => finishGesture(e);
  viewport.onpointercancel = (e) => finishGesture(e, true);
  viewport.onwheel = (e) => {
    if (e.target.closest("#inspector")) return;
    e.preventDefault();
    changeZoom(
      Math.exp(-limit(e.deltaY, -300, 300) * 0.0016),
      surfacePoint(...position(e)),
    );
  };
  viewport.onkeydown = (e) => {
    if (e.target !== viewport) return;
    const step = 0.75 / state.zoom;
    if (e.key === "+" || e.key === "=") changeZoom(1.3);
    else if (e.key === "-") changeZoom(1 / 1.3);
    else if (e.key === "Home") resetCam();
    else if (e.key === "Enter") {
      e.preventDefault();
      clickMap(mapW / 2, mapH / 2);
    }
    else if (
      ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)
    ) {
      e.preventDefault();
      if (state.view === "basin" && !e.shiftKey) {
        if (e.key === "ArrowLeft") state.angle -= 0.12;
        if (e.key === "ArrowRight") state.angle += 0.12;
        if (e.key === "ArrowUp")
          state.pitch = limit(state.pitch + 0.1, 0.19, 1.52);
        if (e.key === "ArrowDown")
          state.pitch = limit(state.pitch - 0.1, 0.19, 1.52);
      } else {
        if (e.key === "ArrowLeft") state.center[0] -= step;
        if (e.key === "ArrowRight") state.center[0] += step;
        if (e.key === "ArrowUp") state.center[1] += step;
        if (e.key === "ArrowDown") state.center[1] -= step;
        clampCamera();
      }
      update();
    } else if (e.key === "Escape") {
      state.selected = null;
      state.draw = 0;
      cutFirst = null;
      sync();
    }
  };
  $("curtain").onpointermove = curtainMove;
  $("curtain").onpointerdown = curtainMove;
  $("curtain").onkeydown = (e) => {
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    state.sectionFrac = limit(
      (state.sectionFrac ?? 0.5) +
        (e.key === "ArrowRight" ? 0.02 : e.key === "ArrowLeft" ? -0.02 : 0),
      0,
      1,
    );
    secHover = {
      z: limit(
        (secHover?.z ?? 0) +
          (e.key === "ArrowDown" ? 25 : e.key === "ArrowUp" ? -25 : 0),
        0,
        secCache?.max || 1000,
      ),
    };
    update();
  };
  new ResizeObserver(update).observe(viewport);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopPlay();
      endTour();
      sync();
    }
  });
}
fillControls();
wire();
wireData();
sync();
relief.onload = update;
requestAnimationFrame(animation);
requestAnimationFrame(restoreQuery);

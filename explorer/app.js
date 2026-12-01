const overlayContainer = $("overlays"),
  fieldContainer = $("fields");
let timer = null,
  tourTick = null,
  tourStart = 0,
  lastTourStep = -1,
  fetchMessage = "",
  loadSeq = 0;
const replay = () => state.mode === "replay";
const coastal = () => state.mode === "coast";
const visibleField = () => fields.find((f) => f[0] === state.field)[1];
function setShown(id, on) {
  $(id).hidden = !on;
}
function fillControls() {
  fieldContainer.innerHTML = fields
    .map(
      ([key, name]) =>
        '<button class="field" data-field="' +
        key +
        '"><span class="swatch" style="background:linear-gradient(135deg,' +
        colors[key].join(",") +
        ')"></span>' +
        name +
        "</button>",
    )
    .join("");
  overlayContainer.innerHTML =
    overlayDefs
      .map(
        ([k, label, ico, color]) =>
          '<label class="overlay"><i style="color:' +
          color +
          '" data-ico="' +
          ico +
          '"></i>' +
          label +
          '<input type="checkbox" role="switch" id="ov-' +
          k +
          '" aria-label="' +
          label +
          '"></label>',
      )
      .join("") +
    '<button id="features" class="inspect-link">Browse features</button>';
  $("dates").innerHTML = A.dates
    .map(
      (d, i) =>
        '<button data-day="' +
        i +
        '" aria-label="' +
        dateText(d) +
        '">' +
        d.slice(8, 10) +
        "</button>",
    )
    .join("");
  $("compare").innerHTML =
    '<option value="-1">Single date</option>' +
    A.dates
      .map(
        (d, i) =>
          '<option value="' +
          i +
          '">Difference from ' +
          dateText(d) +
          "</option>",
      )
      .join("");
  $("sectionTools").insertAdjacentHTML(
    "beforeend",
    '<button id="basinCut" class="map-btn">Cut basin</button><button id="editCut" class="map-btn">Edit transect</button>',
  );
  icons();
}
function sync() {
  $("mode").value = state.mode;
  document.querySelectorAll("[data-view]").forEach((b) => {
    const on = b.dataset.view === state.view;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", on);
    b.disabled = !replay() && b.dataset.view === "section";
  });
  document.querySelectorAll("[data-field]").forEach((b) => {
    const on = b.dataset.field === state.field;
    b.classList.toggle("selected", on);
    b.setAttribute("aria-pressed", on);
    b.disabled = !replay() && b.dataset.field !== "relief";
  });
  for (const [k] of overlayDefs) {
    const el = $("ov-" + k);
    const available = coastLayers.includes(k) ? coastal() || (k === "rivers" && state.mode === "latest") :
      k === "fish" || (k === "stations" ? !coastal() : replay());
    el.closest("label").hidden = !available;
    el.checked = state.over[k];
    el.disabled = !replay() && ["storm", "glider", "flow"].includes(k);
  }
  setShown("fishControls", state.over.fish);
  $("season").value = state.season;
  $("effort").checked = state.effort;
  $("fishCount").textContent =
    A.fish.filter(fishVisible).length + " survey stations";
  setShown("timeline", replay());
  setShown("livebar", state.mode === "latest");
  setShown("coastbar", coastal());
  fieldContainer.closest("section").hidden = !replay();
  setShown("waterControls", replay() || state.view === "basin");
  $("depth").disabled =
    !replay() || state.field === "sst" || state.view === "section";
  $("depth").value = state.depth;
  $("depthOut").value =
    (state.field === "sst" ? "0" : M.depth[state.depth].toLocaleString()) +
    " m";
  setShown("threeControls", state.view === "basin");
  $("exagOut").value = state.exag + "×";
  $("opacityOut").value = Math.round(state.opacity * 100) + "%";
  setShown("compareControls", replay() && state.field !== "relief");
  $("compare").value = state.compare;
  setShown("sectionPane", state.view === "section");
  setShown("sectionTools", state.view !== "map" && replay());
  setShown("drawCut", state.view === "section");
  setShown("gliderCut", state.view === "section");
  setShown("basinCut", state.view === "basin");
  setShown("editCut", state.view === "basin");
  $("basinCut").textContent = cutOpen ? "Close cut" : "Cut basin";
  $("basinCut").setAttribute("aria-pressed", cutOpen);
  $("drawCut").textContent = state.draw
    ? state.draw === 1
      ? "Choose point A"
      : "Choose point B"
    : "Draw transect";
  $("sectionField").value = state.sectionField;
  $("time").value = state.day;
  $("dateLabel").textContent = dateText(A.dates[state.day]);
  $("guided").innerHTML =
    "<i>" +
    icon("route") +
    "</i>" +
    (state.tour ? "End tour" : "Guided replay");
  $("play").innerHTML = "<i>" + icon(state.playing ? "pause" : "play") + "</i>";
  $("play").setAttribute(
    "aria-label",
    state.playing ? "Pause event" : "Play event",
  );
  document
    .querySelectorAll("[data-day]")
    .forEach((b) => b.classList.toggle("active", +b.dataset.day === state.day));
  $("footHint").textContent =
    state.view === "basin"
      ? "Drag to orbit · Shift-drag to pan."
      : state.view === "section"
        ? "Pick two endpoints to cut the basin."
        : "Select a feature or inspect any ocean point.";
  const f = state.field,
    diff = state.compare >= 0 && f !== "relief",
    unit = f === "salinity" ? "PSU" : "°C";
  const secF = state.sectionField,
    secB = bounds(secF),
    secName = secF === "water_temp" ? "°C" : "PSU";
  const secKey =
    "<span>" +
    secB[0] +
    '</span><b style="background:linear-gradient(90deg,' +
    colors[secF].join(",") +
    ')"></b><span>' +
    secB[1] +
    " " +
    secName +
    "</span>";
  $("sectionKey").innerHTML = secKey;
  $("cutKey").innerHTML = "Section " + secKey;
  setShown("cutKey", state.view === "basin" && cutOpen);
  $("legendName").textContent =
    f === "relief"
      ? "Seafloor depth · m"
      : (diff
          ? "Difference · "
          : f === "sst"
            ? "Surface temperature · "
            : f === "salinity"
              ? "Ocean salinity · "
              : "Ocean temperature · ") + unit;
  $("legendBar").style.background =
    "linear-gradient(90deg," + (diff ? colors.diff : colors[f]).join(",") + ")";
  const b = bounds(f, diff);
  $("legendTicks").innerHTML = (
    f === "relief" ? ["4,500+", "2,000", "0"] : [b[0], (b[0] + b[1]) / 2, b[1]]
  )
    .map((x) => "<span>" + x + "</span>")
    .join("");
  $("liveStatus").textContent =
    fetchMessage ||
    "Saved readings · refresh for the latest available samples.";
  inspector();
  update();
}
function setDay(i, manual = true) {
  if (manual) {
    endTour();
    stopPlay();
    stopProfile();
  }
  state.day = limit(i, 0, 7);
  particles = [];
  if (state.selected?.type === "glider")
    state.selected = {
      type: "glider",
      index: A.glider.indexOf(currentProfile()),
    };
  if (state.selected?.type === "storm") state.selected = null;
  sync();
}
function setView(v) {
  setLayers(false);
  if (areaDrawing) cancelArea();
  state.view = v;
  state.draw = 0;
  cutFirst = null;
  state.sectionFrac = null;
  secHover = null;
  sync();
}
function setMode(mode) {
  endTour();
  stopPlay();
  closeData(false);
  cancelArea();
  activeQuery = null;
  clearQueryHash();
  setLayers(false);
  state.mode = mode;
  state.selected = null;
  state.field = "relief";
  state.compare = -1;
  state.depth = 0;
  state.over = {
    flow: replay(),
    glider: replay(),
    stations: !coastal(),
    rivers: !replay(),
    estuary: coastal(),
    ports: coastal(),
    fish: false,
    storm: replay(),
  };
  cutOpen = false;
  setView("map");
  resetCam();
  if (mode === "latest") refreshStations();
}
function resetCam() {
  state.center = [-89.6, 25.35];
  state.zoom = 1;
  state.angle = -0.36;
  state.pitch = 0.62;
  update();
}
function stopPlay() {
  clearInterval(timer);
  timer = null;
  state.playing = false;
}
function stopPlayingUI() {
  stopPlay();
  sync();
}
function play() {
  endTour();
  if (state.playing) return stopPlayingUI();
  state.playing = true;
  timer = setInterval(() => setDay((state.day + 1) % 8, false), 1400);
  sync();
}
const tourSteps = [
  ["Surface relief · the basin before Laura", "map", "relief", 0],
  ["Daily sea-surface temperature · NOAA OISST", "map", "sst", 2],
  ["Laura’s best track and modeled surface currents", "map", "water_temp", 4],
  ["Seafloor relief · drag to orbit the basin", "basin", "relief", 5],
  [
    "Cut through the water column · HYCOM temperature",
    "basin",
    "water_temp",
    6,
  ],
  [
    "Stommel profiles · observed temperature by depth",
    "section",
    "water_temp",
    7,
  ],
];
function endTour() {
  clearInterval(tourTick);
  tourTick = null;
  state.tour = false;
  $("tourLabel").hidden = true;
}
function guide() {
  if (state.tour) {
    endTour();
    sync();
    return;
  }
  stopPlay();
  state.tour = true;
  tourStart = performance.now();
  lastTourStep = -1;
  resetCam();
  state.compare = -1;
  state.depth = 0;
  state.over = {
    flow: true,
    stations: true,
    glider: true,
    storm: true,
    fish: false,
  };
  function step() {
    const secs = (performance.now() - tourStart) / 1000,
      i = Math.floor(secs / 10);
    if (i >= tourSteps.length) {
      endTour();
      sync();
      return;
    }
    if (i === lastTourStep) return;
    lastTourStep = i;
    const [label, v, f, d] = tourSteps[i];
    state.view = v;
    state.field = f;
    state.day = d;
    state.selected = null;
    cutOpen = i === 4;
    if (i === 5) followGlider(false);
    $("tourLabel").textContent = i + 1 + "/6 · " + label;
    $("tourLabel").hidden = false;
    sync();
  }
  step();
  tourTick = setInterval(step, 220);
}
function followGlider(setChoice = true) {
  const points = A.glider.filter(profileDay);
  if (points.length < 2) return;
  state.cut = points.map((p) => [p.lon, p.lat]);
  state.sectionFrac = null;
  secHover = null;
  state.draw = 0;
  cutFirst = null;
  if (setChoice) selectFeature("glider", A.glider.indexOf(currentProfile()));
  else
    state.selected = {
      type: "glider",
      index: A.glider.indexOf(currentProfile()),
    };
  sync();
}
function selectFeature(type, index, pos = null) {
  if (type === "glider" && !profileDay(A.glider[index]))
    setDay(
      A.dates.findIndex(
        (d) => d.slice(0, 10) === A.glider[index].time.slice(0, 10),
      ),
    );
  state.gliderSample = 0;
  state.selected = { type, index, pos };
  if (type === "grid") state.selected.pos = pos;
  inspector();
  $("mapStatus").textContent = $("inspectKind").textContent + ". " + $("inspectContent").querySelector("h3").textContent;
  update();
}
function miniChart(pairs, kind) {
  if (!pairs.length) return "";
  const w = 200,
    h = kind === "profile" ? 98 : 49,
    pad = 4;
  const xx = pairs.map((p) => p[0]),
    yy = pairs.map((p) => p[1]),
    xmin = Math.min(...xx),
    xmax = Math.max(...xx),
    ymin = Math.min(...yy),
    ymax = Math.max(...yy);
  const gaps = xx
    .slice(1)
    .map((x, i) => x - xx[i])
    .filter((d) => d > 0)
    .sort((a, b) => a - b);
  const gap =
    kind === "profile"
      ? Infinity
      : 3 * (gaps[Math.floor(gaps.length / 2)] || Infinity);
  let prev = -Infinity;
  const path = pairs
    .map(([x, y]) => {
      const start = x - prev > gap || prev === -Infinity;
      prev = x;
      const px = pad + ((x - xmin) / (xmax - xmin || 1)) * (w - pad * 2),
        py =
          kind === "profile"
            ? pad + ((y - ymin) / (ymax - ymin || 1)) * (h - 2 * pad)
            : h - pad - ((y - ymin) / (ymax - ymin || 1)) * (h - 2 * pad);
      return (start ? "M" : "L") + px.toFixed(1) + " " + py.toFixed(1);
    })
    .join("");
  return (
    '<svg class="' +
    kind +
    '" aria-label="' +
    (kind === "profile" ? "Temperature versus depth" : "Observation history") +
    '" viewBox="0 0 ' +
    w +
    " " +
    h +
    '" preserveAspectRatio="none"><path d="M0 ' +
    h / 2 +
    "H" +
    w +
    '" stroke="#dbe4df" stroke-dasharray="3 3"/><path d="' +
    path +
    '" fill="none" stroke="#168578" stroke-width="1.7"/></svg>'
  );
}
let profileTimer = null;
function stopProfile() {
  clearInterval(profileTimer);
  profileTimer = null;
}
function profileReading(p) {
  const sample = p.samples[Math.min(state.gliderSample, p.samples.length - 1)];
  const m = valueZ("water_temp", p.lon, p.lat, sample[0]);
  return (
    num(sample[0], 0) +
    " m · " +
    num(sample[1], 2) +
    " °C observed · " +
    num(m, 2) +
    " °C HYCOM · " +
    num(sample[2], 2) +
    " PSU observed"
  );
}
function inspector() {
  const sel = state.selected;
  $("focusCoast").innerHTML = sel?.type === "case" ? 'Back to Gulf <span aria-hidden="true">↗</span>' : 'Explore Nueces estuary <span aria-hidden="true">→</span>';
  if (sel?.type !== "glider") stopProfile();
  setShown("inspector", !!sel);
  const isCoastal = !!sel && (sel.type === "case" || !!coastFeature(sel.type, sel.index));
  $("inspector").classList.toggle("coastal", isCoastal);
  if (!sel) return;
  if (isCoastal) {
    coastalInspector(sel);
    return;
  }
  let cat = "",
    title = "",
    body = "";
  const meta = (s) => '<div class="inspect-meta">' + s + "</div>",
    reading = (s) => '<div class="reading">' + s + "</div>";
  if (sel.type === "station") {
    const p = A.stations[sel.index],
      all = replay() ? p.history : p.recent,
      when = replay() ? Date.parse(A.dates[state.day]) : Infinity,
      series = all.filter((r) => Date.parse(r[0]) <= when).slice(-72),
      last = series.at(-1);
    cat = p.source;
    title = p.name;
    body =
      meta(p.variable + " · " + p.id) +
      (last
        ? reading(num(last[1], p.unit === "°C" ? 1 : 2) + " " + p.unit) +
          meta(
            stamp(last[0]) +
              " · " +
              ({ v: "verified", p: "preliminary", pass: "QC passed" }[
                last[2]
              ] || "quality unreported"),
          ) +
          (replay()
            ? ""
            : meta(
                (p.feedState || "Saved snapshot") +
                  " · " +
                  Math.max(
                    0,
                    Math.floor((Date.now() - Date.parse(last[0])) / 3600000),
                  ) +
                  " h old",
              )) +
          miniChart(
            series.map((r) => [Date.parse(r[0]), r[1]]),
            "spark",
          ) +
          meta(
            series.length +
              " readings · " +
              series[0][0].slice(5, 16).replace("T", " ") +
              " to " +
              last[0].slice(5, 16).replace("T", " ") +
              " UTC",
          )
        : "No measurement in this time window.");
  } else if (sel.type === "glider") {
    const p = A.glider[sel.index],
      pts = p.samples.filter((q) => q[1] != null);
    cat = "IOOS · TAMU";
    title = "Stommel glider";
    body =
      meta(stamp(p.time) + " · " + here([p.lon, p.lat])) +
      reading(num(p.samples.at(-1)[0], 0) + " m") +
      meta("Deepest accepted sample · " + p.samples.length + " levels") +
      miniChart(
        pts.map((q) => [q[1], q[0]]),
        "profile",
      ) +
      meta("Temperature increases rightward · depth increases downward") +
      '<label class="depth-label" for="sampleDepth">Inspect sampled depth</label><input id="sampleDepth" type="range" min="0" max="' +
      (p.samples.length - 1) +
      '" value="' +
      Math.min(state.gliderSample, p.samples.length - 1) +
      '"><div class="inspect-meta" id="profileReading">' +
      profileReading(p) +
      '</div><button id="cycleProfiles" class="inspect-link">' +
      (profileTimer ? "Pause glider" : "Play glider track") +
      "</button> · " +
      '<button class="inspect-link" id="openProfile">View track section</button>';
  } else if (sel.type === "fish") {
    const p = A.fish[sel.index];
    cat = "SEAMAP · 2024 SURVEY";
    title = "Tow station " + p.id;
    body =
      meta(p.date + " · cruise " + p.cruise) +
      reading(num(p.minutes, 0) + " min") +
      meta("Reported tow duration") +
      meta(
        "Positive survey BIO codes: " +
          num(p.entries, 0) +
          ". Counts describe recorded categories, not abundance.",
      ) +
      meta(here([p.lon, p.lat]));
  } else if (sel.type === "storm") {
    const p = A.storm[sel.index];
    cat = "NHC · BEST TRACK";
    title = "Hurricane Laura";
    body =
      meta(stamp(p[0])) +
      reading(p[3] + " kt") +
      meta("Maximum sustained wind · " + p[4]) +
      meta(here([p[1], p[2]]));
  } else {
    const [x, y] = sel.pos,
      z = terrainZ(x, y),
      v = valueAt(state.field, x, y);
    cat =
      state.field === "relief"
        ? "NOAA · ETOPO1"
        : state.field === "sst"
          ? "NOAA · OISST"
          : "HYCOM · MODEL";
    title = z >= 0 ? "Land elevation" : "Ocean sample";
    body =
      meta(here(sel.pos)) +
      reading(
        state.field === "relief"
          ? num(Math.abs(z), 0) + " m"
          : num(v, 2) + (state.field === "salinity" ? " PSU" : " °C"),
      ) +
      meta(
        state.field === "relief"
          ? z >= 0
            ? "Above sea level"
            : "Below sea level"
          : dateText(A.dates[state.day]) +
              " · " +
              (state.field === "sst" ? 0 : M.depth[state.depth]) +
              " m",
      );
    if (replay() && z < 0) {
      const u = valueAt("water_u", x, y, state.depth),
        vcurrent = valueAt("water_v", x, y, state.depth);
      if (Number.isFinite(u + vcurrent))
        body += meta(
          "HYCOM current: " +
            num(Math.hypot(u, vcurrent), 2) +
            " m/s toward " +
            num(mod(Math.atan2(u, vcurrent) / rad, 360), 0) +
            "° at " +
            M.depth[state.depth] +
            " m",
        );
    }
    if (state.compare >= 0) {
      const diff = v - valueAt(state.field, x, y, state.depth, state.compare);
      body += meta(
        "Difference from " +
          dateText(A.dates[state.compare]) +
          ": " +
          num(diff, 2),
      );
    }
  }
  $("inspectKind").textContent = cat;
  $("inspectContent").innerHTML =
    '<h3 class="inspect-title">' + title + "</h3>" + body +
    '<button id="featureData" class="inspect-link">Get data near this point</button>';
  $("featureData").onclick = () => openData(featureQuery(sel));
  if ($("sampleDepth"))
    $("sampleDepth").oninput = (e) => {
      state.gliderSample = +e.target.value;
      $("profileReading").textContent = profileReading(
        A.glider[state.selected.index],
      );
      update();
    };
  if ($("cycleProfiles"))
    $("cycleProfiles").onclick = () => {
      if (profileTimer) {
        stopProfile();
        inspector();
        return;
      }
      endTour();
      stopPlay();
      profileTimer = setInterval(() => {
        if (state.selected?.type !== "glider" || !replay()) {
          stopProfile();
          return;
        }
        const i = state.selected.index + 1;
        if (i >= A.glider.length) {
          stopProfile();
          inspector();
          return;
        }
        state.selected = { type: "glider", index: i };
        state.day = A.dates.findIndex(
          (d) => d.slice(0, 10) === A.glider[i].time.slice(0, 10),
        );
        state.gliderSample = 0;
        sync();
      }, 650);
      sync();
    };
  if ($("openProfile"))
    $("openProfile").onclick = () => {
      setView("section");
      followGlider();
    };
}
function activateOverlay(k, v) {
  state.over[k] = v;
  const type = {
    glider: "glider",
    stations: "station",
    fish: "fish",
    storm: "storm",
  }[k] || coastType[k];
  if (!v && (state.selected?.type === type || (state.selected?.type === "case" && coastLayers.includes(k)))) state.selected = null;
  sync();
}
function dialog(title, body) {
  setLayers(false);
  $("dialogType").textContent = title;
  $("dialogBody").innerHTML = body;
  if (!$("dialog").open) $("dialog").showModal();
}
function notes() {
  const r = A.findings;
  dialog(
    "RESEARCH · AUGUST 2020",
    '<h2>Where did the model differ from the glider?</h2><p>During the Laura replay, Stommel sampled water down the western Gulf water column. HYCOM ran warmer than the glider at 150–300 m and slightly cooler in the upper 25 m.</p><img class="study-figure" alt="Model minus glider temperature by depth, plotted from the values in the table" src="data:image/png;base64,' +
      r.figure +
      '"><table><thead><tr><th>Depth</th><th>Profiles</th><th>Model − glider</th></tr></thead><tbody>' +
      r.bins
        .map(
          (b) =>
            "<tr><td>" +
            b.lo +
            "–" +
            b.hi +
            " m</td><td>" +
            b.n +
            "</td><td>" +
            (b.bias > 0 ? "+" : "") +
            b.bias.toFixed(2) +
            " °C</td></tr>",
        )
        .join("") +
      "</tbody></table><p>Each estimate is the median of within-profile median temperature differences. " +
      r.profiles +
      " profiles and " +
      r.samples.toLocaleString() +
      " retained sample rows span eight days. The median horizontal separation was " +
      r.medianKm +
      " km and the largest time offset was " +
      r.maxHours +
      " hours. Same-day noon fields use the nearest sampled model cell and linear interpolation in depth.</p><p>This is agreement along one moving deployment. Model assimilation, sampling location and time can affect the differences. Of " +
      r.trackMatches +
      " time-matched profiles, the closest was " +
      r.closestKm +
      " km from Laura’s center. The shallowest accepted temperature was " +
      r.minTempDepth +
      ' m, leaving zero direct upper-10-m matches to OISST. This deployment alone cannot establish storm-driven cooling or basin-wide forecast skill.</p><button id="seeSection" class="note-action">Inspect the glider section</button><h3>Where fisheries sampling is available</h3><p>The separate 2024 SEAMAP layer contains ' +
      r.fish +
      " station records in bounds. " +
      r.tows30 +
      " report 30-minute tows and " +
      r.usable +
      ' contain at least one populated BIO field. Filtering to 30-minute tows with BIO data leaves 311 June–July and 230 October–November records. Their median positive BIO code counts were 33 and 30. Spatial coverage and survey timing differ. Use the layer to inspect sampling effort. Linking catch to the 2020 storm would require contemporaneous surveys and comparable gear.</p><button id="seeFish" class="note-action">Explore the survey</button>',
  );
  $("seeSection").onclick = () => {
    $("dialog").close();
    setMode("replay");
    setDay(4);
    setView("section");
    followGlider();
  };
  $("seeFish").onclick = () => {
    $("dialog").close();
    setView("map");
    activateOverlay("fish", true);
    setLayers(true);
  };
}
function sources() {
  const refs = [
    ["USGS Water Data API", C.gauges[0].source, "Three Gulf-draining river gauges. The coastal collection contains instantaneous discharge for June 2023 in cubic feet per second, with original approval status and qualifiers."],
    ["GCOOS Nueces Delta 2 archive", C.estuary.source, "June 2023 practical salinity and water temperature at their reported UTC times and depths. Each variable requires aggregate quality flag 1."],
    ["USACE Principal Ports", C.ports.source, "Calendar-year 2023 waterborne cargo in provider-reported tons. Symbols represent 28 selected U.S. Gulf port districts at their published polygon centers."],
    ["USGS downstream river network", C.hydro.riverSource, "The local coastal map follows the NLDI downstream mainstem from the Mathis gauge to the Nueces estuary."],
    ["USGS topographic reference map", C.hydro.topo.source, escapeText(C.hydro.topo.attribution)],
    ["Census TIGERweb areal hydrography", C.hydro.baySource, "The local map shows published outlines of Nueces, Corpus Christi and Redfish bays."],
    [
      "NOAA ETOPO1 relief",
      "https://coastwatch.pfeg.noaa.gov/erddap/griddap/etopo180.html",
      "Land and seabed sampled every 2 arcminutes. Contours and hillshade are derived from this elevation grid.",
    ],
    [
      "HYCOM Gulf 1/25° analysis",
      "https://www.hycom.org/data/gomu0pt04/expt-90pt1m000",
      "Eight noon UTC fields, August 22–29, 2020. Display subset at 0.32° horizontal spacing and 14 depths. Animated trails show instantaneous velocity direction and relative speed with accelerated motion.",
    ],
    [
      "NOAA OISST v2.1",
      "https://www.ncei.noaa.gov/products/optimum-interpolation-sst",
      "Daily 0.25° gridded surface analysis. Difference layers subtract the selected reference day.",
    ],
    [
      "IOOS Stommel deployment",
      "https://gliders.ioos.us/erddap/tabledap/Stommel-20200813T1200.html",
      "Temperature and salinity use each variable’s passing aggregate QARTOD flag. Samples use the profile position and timestamp. TAMU deployment is also cataloged by GCOOS GANDALF.",
    ],
    [
      "NOAA Hurricane Database",
      "https://www.nhc.noaa.gov/data/#hurdat",
      "Laura (AL132020) best-track points and intensity. Dashed segments show the remainder of the archived track.",
    ],
    [
      "NOAA CO-OPS station API",
      "https://api.tidesandcurrents.noaa.gov/api/prod/",
      "Verified hourly historical water levels and timestamped recent water levels relative to local MLLW. Coastal observations may be preliminary.",
    ],
    [
      "GCOOS Nueces Delta 2",
      "https://erddap.gcoos.org/erddap/tabledap/CBI_042.html",
      "Available temperature observations with passing aggregate flags. The station archive begins after this replay.",
    ],
    [
      "SEAMAP survey extract",
      "https://github.com/fish-pace/2026-proj-hypoxia-zones/tree/0992ad755376c79b3fae8d50e28c8bdafbbd44f6/data/inSitu_data",
      "FISH-PACE working file, June–November 2024. 590 station records within 99–79°W and 18–32°N. A positive BIO field is a recorded survey category; species identity and catch units are not inferred.",
    ],
  ];
  dialog(
    "PROVENANCE",
    "<h2>Data sources</h2><ul class='sources-list'>" +
      refs
        .map(
          ([n, url, desc]) =>
            '<li><a href="' +
            url +
            '" target="_blank" rel="noopener">' +
            n +
            "</a><br>" +
            desc +
            "</li>",
        )
        .join("") +
      "</ul>",
  );
}
function browse() {
  const groups = [];
  if (state.over.rivers) groups.push(["USGS river gauges", "gauge", C.gauges.map((p,i) => [i, escapeText(p.name)])]);
  if (state.over.estuary) groups.push(["GCOOS estuary sensor", "estuary", [[0, C.estuary.name]]]);
  if (state.over.ports) groups.push(["Annual cargo at Gulf ports", "port", C.ports.items.map((p,i) => [i, escapeText(p.name)])]);
  if (state.over.stations)
    groups.push([
      "Coastal stations",
      "station",
      A.stations
        .map((p, i) => [i, p.name])
        .filter(([i]) => !replay() || A.stations[i].history.length),
    ]);
  if (replay() && state.over.glider)
    groups.push([
      "Glider profiles",
      "glider",
      A.glider.map((p, i) => [
        i,
        p.time.slice(5, 16).replace("T", " ") + " UTC",
      ]),
    ]);
  if (state.over.fish)
    groups.push([
      "2024 survey stations",
      "fish",
      A.fish
        .map((p, i) => [i, p.id + " · " + p.date])
        .filter(([i]) => fishVisible(A.fish[i])),
    ]);
  if (replay() && state.over.storm)
    groups.push([
      "Storm positions",
      "storm",
      A.storm
        .map((p, i) => [i, p[0].slice(5, 16).replace("T", " ") + " UTC"])
        .filter(([i]) => A.storm[i][0] <= A.dates[state.day]),
    ]);
  dialog(
    "ATLAS",
    "<h2>Browse visible features</h2>" +
      (groups.length
        ? '<label for="featureSelect">Station, profile or track point</label><select class="feature-picker" id="featureSelect">' +
          groups
            .map(
              ([n, t, items]) =>
                '<optgroup label="' +
                n +
                '">' +
                items
                  .map(
                    ([i, s]) =>
                      '<option value="' + t + ":" + i + '">' + s + "</option>",
                  )
                  .join("") +
                "</optgroup>",
            )
            .join("") +
          '</select><p><button id="featureGo" class="note-action">Inspect feature</button></p>'
        : "<p>Enable a map overlay to browse its records.</p>"),
  );
  if ($("featureGo"))
    $("featureGo").onclick = () => {
      const [t, i] = $("featureSelect").value.split(":");
      $("dialog").close();
      setLayers(false);
      selectFeature(t, +i);
      $("closeInspect").focus({preventScroll:true});
    };
}

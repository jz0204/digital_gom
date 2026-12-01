const C = A.coast;
const topoImage = new Image();
let coastalBackdrop = null;
topoImage.onload = () => {
  const canvas = document.createElement("canvas");
  canvas.width = topoImage.width; canvas.height = topoImage.height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(topoImage,0,0);
  ctx.globalCompositeOperation = "destination-in";
  const edges = [ctx.createLinearGradient(0,0,canvas.width,0),ctx.createLinearGradient(0,0,0,canvas.height)];
  for (const gradient of edges) {
    gradient.addColorStop(0,"transparent"); gradient.addColorStop(.055,"black");
    gradient.addColorStop(.945,"black"); gradient.addColorStop(1,"transparent");
    ctx.fillStyle = gradient; ctx.fillRect(0,0,canvas.width,canvas.height);
  }
  coastalBackdrop = canvas; update();
};
topoImage.src = "data:image/jpeg;base64," + C.hydro.topo.image;
const coastLayers = ["rivers", "estuary", "ports"];
const coastType = { rivers: "gauge", estuary: "estuary", ports: "port" };
const coastDates = Array.from({ length: 30 }, (_, i) => "2023-06-" + String(i + 1).padStart(2, "0"));
const corpus = C.ports.items.find((p) => p.id === "2436");
const nueces = C.gauges.find((p) => p.id === "USGS-08211000");
const gulfNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
let coastDay = 14;

function escapeText(value) {
  return String(value).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
function attributedLink(url, label) {
  return `<a href="${escapeText(url)}" target="_blank" rel="noopener">${escapeText(label)}</a>`;
}
function coastFeature(type, index) {
  if (type === "gauge") return C.gauges[index];
  if (type === "estuary") return C.estuary;
  if (type === "port") return C.ports.items[index];
  return null;
}
function dayMeans(rows, column) {
  const days = new Map();
  for (const row of rows) {
    if (!Number.isFinite(row[column])) continue;
    const day = row[0].slice(0, 10);
    const bin = days.get(day) || { sum: 0, n: 0 };
    bin.sum += row[column];
    bin.n++;
    days.set(day, bin);
  }
  return coastDates.map((date) => {
    const d = days.get(date);
    return { date, value: d ? d.sum / d.n : null, n: d?.n || 0 };
  });
}
const coastSeries = {
  gauges: C.gauges.map((g) => dayMeans(g.rows, 1)),
  salinity: dayMeans(C.estuary.rows, 2),
  temperature: dayMeans(C.estuary.rows, 3),
};
const nuecesFlow = coastSeries.gauges[C.gauges.indexOf(nueces)];
const pairedCount = coastDates.filter((_, i) => nuecesFlow[i].n && coastSeries.salinity[i].n).length;

function dayPicker() {
  return '<label class="case-date" for="coastDay">Observation day (UTC)</label><select id="coastDay">' +
    coastDates.map((d, i) => `<option value="${i}" ${i === coastDay ? "selected" : ""}>${dateText(d)}</option>`).join("") + "</select>";
}
function coastValue(row, digits = 2) {
  return row.n ? row.value.toLocaleString("en-US", {maximumFractionDigits: digits}) : "No samples";
}
function dayChart(label, unit, series, color) {
  const values = series.filter((r) => r.n).map((r) => r.value);
  const lo = Math.min(...values), hi = Math.max(...values);
  const x = (i) => 4 + i * 232 / 29;
  const y = (v) => 34 - 29 * (v - lo) / (hi - lo || 1);
  let path = "", previous = false;
  series.forEach((r, i) => {
    if (r.n) path += (previous ? "L" : "M") + x(i).toFixed(1) + "," + y(r.value).toFixed(1);
    previous = !!r.n;
  });
  const r = series[coastDay];
  return `<div class="coast-reading"><div>${label}<small>${r.n} samples · daily mean</small></div><strong>${coastValue(r)}${r.n ? " " + unit : ""}</strong></div>
    <svg class="paired-spark" viewBox="0 0 240 39" aria-hidden="true"><path d="M4 36H236" stroke="#c2d0ca"/>
    <path d="M${x(coastDay)} 2V36" stroke="#708687" stroke-dasharray="2 2"/><path d="${path}" fill="none" stroke="${color}" stroke-width="2"/>
    ${r.n ? `<circle cx="${x(coastDay)}" cy="${y(r.value)}" r="3.5" fill="${color}"/>` : ""}</svg>`;
}
function pairTable() {
  const rows = coastDates.map((d, i) => `<tr><th scope="row">${d.slice(8)}</th><td>${coastValue(nuecesFlow[i])}</td><td>${coastValue(coastSeries.salinity[i])}</td></tr>`);
  return `<details><summary>Daily values in a table</summary><table><caption>June 2023 · UTC daily means</caption><thead><tr><th>Day</th><th>Flow (ft³/s)</th><th>Salinity (PSS-78)</th></tr></thead><tbody>${rows.join("")}</tbody></table></details>`;
}
function focusNueces() {
  if (state.mode !== "coast") setMode("coast");
  setLayers(false);
  closeData(false);
  state.over.rivers = state.over.estuary = state.over.ports = true;
  state.center = [-97.61, mapW < 650 ? 27.62 : 27.92];
  state.zoom = 16;
  state.view = "map";
  state.selected = {type: "case", index: 0};
  sync();
  $("closeInspect").focus({preventScroll: true});
  $("mapStatus").textContent = "Nueces estuary. Upstream flow, delta salinity and annual port cargo.";
}
function coastalInspector(sel) {
  const p = coastFeature(sel.type, sel.index);
  const source = sel.type === "gauge" ? "USGS · STREAMGAGE" : sel.type === "estuary" ? "GCOOS · ESTUARY" : "USACE · PORT DISTRICT";
  let title = p?.name || "Nueces estuary", body;
  if (sel.type === "case") {
    body = `<div class="inspect-meta">Compare the Nueces River near Mathis with a sensor ${Math.round(km([nueces.lon,nueces.lat],[C.estuary.lon,C.estuary.lat]))} km away in the delta.</div>` +
      dayPicker() + dayChart("Upstream river flow", "ft³/s", nuecesFlow, "#23629c") +
      dayChart("Delta salinity", "PSS-78", coastSeries.salinity, "#087366") +
      `<div class="inspect-meta">${pairedCount} of 30 days have readings at both sites. Lines use separate scales. Water travel time can differ from this same-day comparison.</div>` +
      pairTable() + `<div class="coast-reading"><span>Port of Corpus Christi<small>Calendar 2023 · USACE</small></span><strong>${(corpus.total / 1e6).toFixed(1)}M tons</strong></div>`;
  } else if (sel.type === "gauge" && state.mode === "latest") {
    const rows = p.recent || [], last = rows.at(-1);
    body = last ? `<div class="reading">${gulfNumber.format(last[1])} ft³/s</div><div class="inspect-meta">${stamp(last[0])} · ${Math.max(0,Math.floor((Date.now()-Date.parse(last[0]))/3600000))} h old<br>${escapeText(last[2])} ${escapeText(last[3] || "")} · ${p.feedState}</div>` +
      miniChart(rows.map(r=>[Date.parse(r[0]),r[1]]),"spark") : '<p class="inspect-meta">No recent reading available. Use Refresh to request this gauge.</p>';
    body += '<div class="inspect-meta">' + attributedLink(p.source,"USGS station record") + '</div>';
  } else if (sel.type === "port") {
    const lines = [["Domestic", p.domestic], ["Foreign", p.foreign], ["Imports", p.imports], ["Exports", p.exports]];
    body = `<div class="inspect-meta">Calendar year ${C.ports.year} · USACE port ${p.id}</div>
      <div class="reading">${gulfNumber.format(p.total)} tons</div><div class="inspect-meta">Annual waterborne cargo. Map point is the center of the published port district.</div>
      <div class="coast-readings">${lines.map(([label, v]) => `<div class="coast-reading"><span>${label}</span><b>${gulfNumber.format(v)} tons</b></div>`).join("")}</div>
      <div class="inspect-meta">Imports and exports make up foreign cargo. ${attributedLink(C.ports.source, "USACE Principal Ports")}</div>`;
  } else {
    const isRiver = sel.type === "gauge";
    body = `<div class="inspect-meta">${escapeText(p.id)} · ${here([p.lon, p.lat])}</div>` + dayPicker() +
      (isRiver ? dayChart("River discharge", "ft³/s", coastSeries.gauges[sel.index], "#23629c")
        : dayChart("Practical salinity", "PSS-78", coastSeries.salinity, "#087366") +
          dayChart("Water temperature", "°C", coastSeries.temperature, "#a25931")) +
      `<div class="inspect-meta">${isRiver ? "Mean of available instantaneous readings. Exports include provider approval and qualifiers." : "Means include observations passing the variable’s aggregate quality check."} ${attributedLink(p.source, "Station record")}</div>`;
  }
  if (coastal() && (p === nueces || p === C.estuary || p === corpus))
    body += '<button id="connectEstuary" class="inspect-link">Compare river and estuary</button>';
  body += '<button id="localData" class="inspect-link">Get data for this area</button>';
  $("inspectKind").textContent = sel.type === "case" ? "COASTAL CONNECTIONS" : source;
  $("inspectContent").innerHTML = `<h3 class="inspect-title">${escapeText(title)}</h3>` + body;
  if ($("coastDay")) $("coastDay").onchange = (event) => {
    coastDay = +event.target.value;
    coastalInspector(sel);
    $("coastDay").focus({preventScroll: true});
    $("mapStatus").textContent = dateText(coastDates[coastDay]) + ". " + $("inspectContent").querySelector(".coast-reading").innerText;
  };
  if ($("connectEstuary")) $("connectEstuary").onclick = focusNueces;
  $("localData").onclick = () => {
    const bounds = sel.type === "case" ? [-98,27.70,-97.35,28.14] : [p.lon-.1,p.lat-.1,p.lon+.1,p.lat+.1];
    openData(state.mode === "latest" ? {bounds} : {bounds, from: "2023-06-01", to: "2023-06-30"});
  };
}

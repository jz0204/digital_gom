const dataSources = {
  glider: "https://gliders.ioos.us/erddap/tabledap/Stommel-20200813T1200.html",
  model: "https://www.hycom.org/data/gomu0pt04/expt-90pt1m000",
  fish: "https://github.com/fish-pace/2026-proj-hypoxia-zones/blob/0992ad755376c79b3fae8d50e28c8bdafbbd44f6/data/inSitu_data/seamap_with_species.csv",
  tides: "https://api.tidesandcurrents.noaa.gov/api/prod/",
};
const boundIds = ["qWest", "qSouth", "qEast", "qNorth"];
let activeQuery = null, areaDrawing = false, areaAnchor = null, areaPointer = null;

function setLayers(open, focus = false) {
  $("sidebar").hidden = !open;
  $("sidebar").classList.toggle("open", open);
  $("layerBtn").setAttribute("aria-expanded", open);
  if (open) closeData(false);
  if (focus) $(open ? "closeLayers" : "layerBtn").focus({preventScroll:true});
}
function sortedBounds(a, b) {
  return [Math.min(a[0],b[0]), Math.min(a[1],b[1]), Math.max(a[0],b[0]), Math.max(a[1],b[1])];
}
function viewBounds() {
  if (state.view === "basin" && camProjection) {
    const corners = [[0,0],[mapW,0],[0,mapH],[mapW,mapH]].map(([x,y]) => surfacePoint(x,y));
    return [Math.min(...corners.map(p=>p[0])), Math.min(...corners.map(p=>p[1])),
      Math.max(...corners.map(p=>p[0])), Math.max(...corners.map(p=>p[1]))];
  }
  return sortedBounds(inverse(0,0), inverse(mapW,mapH));
}
function defaultQuery() {
  let from = "2023-06-01", to = "2023-06-30";
  if (replay()) [from, to] = [A.dates[0], A.dates.at(-1)].map(t => t.slice(0,10));
  if (state.mode === "latest") {
    to = new Date().toISOString().slice(0,10);
    from = new Date(Date.now() - 7 * 86400000).toISOString().slice(0,10);
  }
  return {bounds:viewBounds(), from, to, min:0, max:5000};
}
function inArea(p, bounds) {
  const [w,s,e,n] = bounds;
  return p.lon >= w && p.lon <= e && p.lat >= s && p.lat <= n;
}
function inDates(time, q) {
  const day = time.slice(0,10);
  return day >= q.from && day <= q.to;
}
function indices(array, predicate) {
  const found = [];
  array.forEach((v,i) => { if (predicate(v)) found.push(i); });
  return found;
}
function gridSubset(q) {
  const [w,s,e,n] = q.bounds;
  const selected = {
    time: indices(A.dates, d => inDates(d,q)), depth: indices(M.depth, z => z >= q.min && z <= q.max),
    lat: indices(M.lat, y => y >= s && y <= n), lon: indices(M.lon, x => x >= w && x <= e),
  };
  const positions = [];
  for (const z of selected.depth) for (const y of selected.lat) for (const x of selected.lon)
    positions.push((z * M.lat.length + y) * M.lon.length + x);
  let wet = 0;
  for (const day of selected.time) {
    const frame = M.frames[day].water_temp, fill = M.packing.water_temp[2];
    for (const i of positions) if (frame[i] !== fill) wet++;
  }
  return {selected,positions,wet};
}
function prepareData(q) {
  const groups = [];
  const sensorColumns = ["provider","site_id","time_utc","longitude","latitude","depth_m","variable","value","unit","quality","qualifier","source"];
  const format = n => n.toLocaleString("en-US");
  function csvGroup(key, name, rows, columns, detail) {
    if (rows.length) groups.push({key, name, detail, count:rows.length, format:"CSV", create:() => csvFile(columns,rows)});
  }
  const rivers = [], estuaryRows = [], stations = [], gliders = [];
  for (const p of C.gauges.filter(p => inArea(p,q.bounds))) {
    for (const [t,v,quality,qualifier] of [...p.rows,...(p.recent || [])]) if (inDates(t,q))
      rivers.push(["USGS",p.id,t,p.lon,p.lat,null,"discharge",v,"ft^3/s",quality,qualifier,p.source]);
  }
  csvGroup("usgs","USGS river flow",rivers,sensorColumns,format(rivers.length) + " instantaneous readings · ft³/s");
  const est = C.estuary;
  if (inArea(est,q.bounds)) for (const [t,z,salt,temp] of est.rows) {
    if (!inDates(t,q)) continue;
    if (salt !== null) estuaryRows.push(["GCOOS / CBI",est.id,t,est.lon,est.lat,z,"practical_salinity",salt,"1e-3","QARTOD 1","",est.source]);
    if (temp !== null) estuaryRows.push(["GCOOS / CBI",est.id,t,est.lon,est.lat,z,"sea_surface_temperature",temp,"degree_Celsius","QARTOD 1","",est.source]);
  }
  csvGroup("gcoos","GCOOS estuary sensor",estuaryRows,sensorColumns,format(estuaryRows.length) + " passing salinity and temperature readings");
  if (inArea(nueces,q.bounds) && inArea(est,q.bounds)) {
    const rows = coastDates.flatMap((date,i) => inDates(date,q) ? [[date,nueces.id,nuecesFlow[i].value,nuecesFlow[i].n,
      est.id,coastSeries.salinity[i].value,coastSeries.salinity[i].n,coastSeries.temperature[i].value,coastSeries.temperature[i].n,nueces.source,est.source]] : []);
    const paired = rows.filter(r => r[3] && r[6]).length;
    csvGroup("paired","Nueces daily comparison",rows,["day_utc","usgs_id","mean_flow_ft3_s","flow_samples","gcoos_id","mean_practical_salinity","salinity_samples","mean_temperature_degC","temperature_samples","usgs_source","gcoos_source"],
      paired + " of " + rows.length + " days have both flow and salinity");
  }
  if (q.from <= C.ports.year + "-12-31" && q.to >= C.ports.year + "-01-01") {
    const ports = C.ports.items.filter(p => inArea(p,q.bounds)).map(p => [p.id,p.name,p.lon,p.lat,C.ports.year+"-01-01",C.ports.year+"-12-31","calendar_year",p.total,p.domestic,p.foreign,p.imports,p.exports,"tons",C.ports.source]);
    csvGroup("ports","Annual port cargo",ports,["usace_port_id","port_name","centroid_lon","centroid_lat","period_start","period_end","time_grain","total","domestic","foreign","imports","exports","unit","source"],
      format(ports.length) + (ports.length === 1 ? " port district" : " port districts") + " · full calendar year " + C.ports.year);
  }
  A.stations.filter(p => inArea(p,q.bounds)).forEach(p => {
    const source = p.id === est.id ? est.source : dataSources.tides;
    // A refreshed feed supersedes any archived row at the same site and instant.
    const readings = new Map([...p.history,...p.recent].map(row => [row[0],row]));
    for (const [t,v,quality] of readings.values()) if (inDates(t,q))
      stations.push([p.source,p.id,t,p.lon,p.lat,null,p.variable,v,p.unit,quality,"",source]);
  });
  csvGroup("stations","Coastal station readings",stations,sensorColumns,format(stations.length) + " timestamped NOAA / GCOOS records");
  A.glider.filter(p => inArea(p,q.bounds) && inDates(p.time,q)).forEach(p => {
    for (const [z,t,s] of p.samples) if (z >= q.min && z <= q.max) gliders.push([p.id,p.time,p.lon,p.lat,z,t,s, t === null ? "" : 1,s === null ? "" : 1,dataSources.glider]);
  });
  csvGroup("glider","Stommel glider",gliders,["profile_id","profile_time_utc","profile_lon","profile_lat","depth_m","temperature_degC","practical_salinity","temperature_qartod","salinity_qartod","source"],
    format(gliders.length) + " depth samples · temperature and salinity");
  const fish = A.fish.filter(p => inArea(p,q.bounds) && inDates(p.date,q)).map(p => [p.id,p.cruise,p.date,p.lon,p.lat,p.minutes,p.entries,dataSources.fish]);
  csvGroup("fish","SEAMAP fisheries effort",fish,["station_id","cruise_id","survey_date","longitude","latitude","tow_minutes","positive_bio_codes","source"],
    fish.length + " dated survey tows · published station positions");
  const grid = gridSubset(q);
  if (grid.wet) groups.push({key:"model",name:"HYCOM ocean model",format:"NetCDF",count:grid.wet,
    detail:format(grid.wet) + " valid temperature cells across time and depth · 4 fields",create:() => modelFile(grid)});
  return groups;
}
function csvFile(columns, rows) {
  function field(v) {
    const s = v == null ? "" : String(v);
    return /[",\r\n]/.test(s) ? '"' + s.replaceAll('"','""') + '"' : s;
  }
  return new Blob([[columns,...rows].map(row=>row.map(field).join(",")).join("\r\n") + "\r\n"],{type:"text/csv;charset=utf-8"});
}
function saveBlob(blob, filename) {
  const u = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = u; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(u), 5000);
}
function downloadSection() {
  drawSection();
  if (!secCache) return;
  const {coords,max} = secCache, length = cutGeometry().total, field = state.sectionField;
  const unit = field === "salinity" ? "1e-3" : "degree_Celsius", rows = [];
  const distance = i => +(length*i/(coords.length-1)).toFixed(3);
  coords.forEach(([lon,lat],i) => {
    const c = cell(M,lon,lat);
    if (c < 0) return;
    const x = M.lon[c % M.lon.length], y = M.lat[Math.floor(c/M.lon.length)], floor = -terrainZ(lon,lat);
    M.depth.forEach((z,level) => {
      const value = valueAt(field,lon,lat,level);
      if (z <= floor && Number.isFinite(value)) rows.push(["HYCOM grid",A.dates[state.day],distance(i),lon,lat,x,y,
        km([lon,lat],[x,y]).toFixed(3),z,field,value,unit,"","",dataSources.model]);
    });
  });
  for (const {profile:p,nearest,distance:offset} of sectionProfiles(coords)) {
    for (const sample of p.samples) {
      const value = sample[field === "salinity" ? 2 : 1];
      if (sample[0] <= max && value !== null) rows.push(["Glider observation",p.time,distance(nearest),...coords[nearest],p.lon,p.lat,
        offset.toFixed(3),sample[0],field,value,unit,p.id,"QARTOD 1",dataSources.glider]);
    }
  }
  const cols = ["record_type","time_utc","along_section_km","section_lon","section_lat","source_lon","source_lat","source_offset_km","depth_m","variable","value","unit","profile_id","quality","source"];
  saveBlob(csvFile(cols,rows),"gulf-transect-"+field+"-"+A.dates[state.day].slice(0,10)+".csv");
  $("mapStatus").textContent = rows.length + " section records exported.";
}
function validQuery(q) {
  const [w,s,e,n] = q.bounds;
  const validDate = t => /^\d{4}-\d{2}-\d{2}$/.test(t) && Number.isFinite(Date.parse(t)) && new Date(t).toISOString().slice(0,10) === t;
  return q.bounds.every(Number.isFinite) && w >= -180 && w < e && e <= 180 && s >= -90 && s < n && n <= 90 &&
    validDate(q.from) && validDate(q.to) && q.from <= q.to && Number.isFinite(q.min) && Number.isFinite(q.max) && q.min >= 0 && q.max >= q.min;
}
function fillQuery(q) {
  boundIds.forEach((id,i) => $(id).value = Number(q.bounds[i].toFixed(5)));
  $("qFrom").value = q.from; $("qTo").value = q.to;
  $("qMin").value = q.min; $("qMax").value = q.max;
  $("qPeriod").value = "";
}
function coastalRequests(q) {
  const requests = {};
  for (const gauge of C.gauges.filter(g => inArea(g,q.bounds))) {
    for (const [series,rows] of [["archive",gauge.rows],["recent",gauge.recent || []]]) {
      const times = rows.map(row=>row[0]).filter(t=>inDates(t,q));
      if (!times.length) continue;
      const url = new URL(gauge.query);
      url.searchParams.set("time",times[0] + "/" + times.at(-1));
      requests[gauge.id + "-" + series] = url.href;
    }
  }
  if (inArea(C.estuary,q.bounds)) {
    const recent = A.stations.find(p=>p.id === C.estuary.id).recent;
    for (const [series,rows] of [["archive",C.estuary.rows],["recent",recent]]) {
      const times = rows.map(row=>row[0]).filter(t=>inDates(t,q));
      if (!times.length) continue;
      const variables = "time,latitude,longitude,depth,sea_surface_temperature_1,sea_surface_temp_qc_1_agg" +
        (series === "archive" ? ",sea_water_practical_salinity_1,sal_qc_1_agg" : "");
      requests["GCOOS-CBI_042-" + series] = C.estuary.source.replace(".html",".json") + "?" + variables +
        "&time%3E=" + times[0] + "&time%3C=" + times.at(-1);
    }
  }
  const ports = C.ports.items.filter(p=>inArea(p,q.bounds));
  if (ports.length && q.from <= C.ports.year+"-12-31" && q.to >= C.ports.year+"-01-01") {
    const url = new URL(C.ports.query);
    url.searchParams.set("where","PORT IN (" + ports.map(p=>p.id).join(",") + ")");
    requests["USACE-ports-" + C.ports.year] = url.href;
  }
  return requests;
}
function coastalPython(requests) {
  return `"""Re-fetch the selected USGS, GCOOS and USACE source records using Python 3.
The portal CSVs preserve the packaged snapshot. Providers can revise their records.
GCOOS exports use the corresponding variable's aggregate quality flag of 1.
USACE tonnage covers the full calendar year. Confirm the year on source refresh.
"""
import json
from pathlib import Path
from urllib.request import urlopen

REQUESTS = ${JSON.stringify(requests,null,4)}
PORT_LAYER = "${C.ports.source}"


def fetch(url):
    with urlopen(url, timeout=90) as response:
        return json.load(response)


def main():
    folder = Path("gulf-source-data")
    folder.mkdir(exist_ok=True)
    for name, url in REQUESTS.items():
        if name.startswith("USACE") and "CY ${C.ports.year}" not in fetch(PORT_LAYER + "?f=json")["description"]:
            raise ValueError("The port service reporting year has changed.")
        data = fetch(url)
        page = data
        while name.startswith("USGS"):
            link = next((x["href"] for x in page.get("links", []) if x["rel"] == "next"), None)
            if not link:
                break
            page = fetch(link)
            data["features"].extend(page["features"])
        path = folder / (name + ".json")
        path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        print(path)


if __name__ == "__main__":
    main()
`;
}
let currentGroups = [];
function refreshQuery() {
  const q = {bounds:boundIds.map(id => $(id).valueAsNumber),from:$("qFrom").value,to:$("qTo").value,
    min:$("qMin").valueAsNumber,max:$("qMax").valueAsNumber};
  const valid = validQuery(q);
  activeQuery = valid ? q : null;
  currentGroups = valid ? prepareData(q) : [];
  $("manifestData").disabled = $("shareData").disabled = !valid;
  $("pythonData").hidden = !valid || !Object.keys(coastalRequests(q)).length;
  $("shareWrap").hidden = true;
  $("queryStatus").textContent = !valid ? "Enter ordered geographic bounds, valid dates and an increasing or equal depth range." :
    currentGroups.length ? currentGroups.length + " data products across collections in this area and period." : "No packaged records here for these dates. Change the area or period.";
  $("dataResults").innerHTML = currentGroups.map(g => `<div class="download-row"><div><strong>${g.name}</strong><small>${g.detail}</small></div><button type="button" data-download="${g.key}" aria-label="Download ${g.name} as ${g.format}">${g.format} ↓</button></div>`).join("");
  update();
}
function openData(options = null) {
  endTour(); stopPlay(); stopProfile();
  setLayers(false);
  state.selected = null;
  sync();
  cancelArea();
  fillQuery(options ? {...defaultQuery(), ...options} : (activeQuery || defaultQuery()));
  if (!$("dataDialog").open) $("dataDialog").show();
  refreshQuery();
  $("closeData").focus({preventScroll:true});
}
function featureQuery(sel) {
  const coastalSite = coastFeature(sel.type,sel.index);
  const feature = coastalSite || ({station:A.stations, glider:A.glider, fish:A.fish})[sel.type]?.[sel.index];
  const storm = sel.type === "storm" ? A.storm[sel.index] : null;
  const point = feature ? [feature.lon,feature.lat] : storm ? storm.slice(1,3) : sel.pos;
  if (!point) return null;
  const [x,y] = point, q = {...defaultQuery(), bounds:[x-.2,y-.2,x+.2,y+.2]};
  const date = sel.type === "glider" ? feature.time : sel.type === "fish" ? feature.date : storm?.[0];
  if (date) q.from = q.to = date.slice(0,10);
  return q;
}
function closeData(focus = true) {
  if (!$("dataDialog").open) return;
  $("dataDialog").close();
  if (focus) $("getData").focus({preventScroll:true});
  update();
}
function clearQueryHash() {
  if (location.hash.startsWith("#data?")) history.replaceState(null,"",location.href.split("#")[0]);
}
function queryLink() {
  const q = activeQuery;
  const params = new URLSearchParams({mode:state.mode,bbox:q.bounds.join(","),from:q.from,to:q.to,min:q.min,max:q.max});
  return "#data?" + params;
}
function restoreQuery() {
  if (!location.hash.startsWith("#data?")) return;
  const hash = location.hash, p = new URLSearchParams(hash.slice(6)), raw = (p.get("bbox") || "").split(",");
  if (raw.length !== 4 || raw.some(v => !v.trim()) || !p.has("min") || !p.has("max")) return;
  const q = {bounds:raw.map(Number),from:p.get("from") || "",to:p.get("to") || "",min:Number(p.get("min")),max:Number(p.get("max"))};
  if (!validQuery(q)) return;
  const mode = p.get("mode");
  if (["coast","replay","latest"].includes(mode) && mode !== state.mode) {
    setMode(mode);
    history.replaceState(null,"",hash);
  }
  const [w,s,e,n] = q.bounds;
  state.center = [(w+e)/2,(s+n)/2]; clampCamera();
  const base = Math.min(mapW / (18.6 * cosRef), mapH / 13.3);
  state.zoom = limit(Math.min(mapW / ((e-w)*cosRef), mapH / (n-s)) * .86 / base,.7,coastal() ? 24 : 10);
  openData(q);
}
function cancelArea() {
  areaDrawing = false; areaAnchor = areaPointer = null;
  $("areaHint").hidden = true;
  update();
}
function chooseAreaPoint(p) {
  if (!areaAnchor) {
    areaAnchor = p;
    $("areaPrompt").textContent = "Select the opposite corner.";
    $("mapStatus").textContent = $("areaPrompt").textContent;
    update(); return;
  }
  const bounds = sortedBounds(areaAnchor,p);
  if (bounds[2]-bounds[0] < .0001 || bounds[3]-bounds[1] < .0001) return;
  openData({...activeQuery,bounds});
}
function drawQueryArea(ctx) {
  let b;
  if (areaDrawing && areaAnchor) b = sortedBounds(areaAnchor, areaPointer || areaAnchor);
  else if ($("dataDialog").open && activeQuery) b = activeQuery.bounds;
  if (!b) return;
  const a = geoXY([b[0],b[3]]), e = geoXY([b[2],b[1]]);
  ctx.save();
  ctx.fillStyle = "#9fefd61a"; ctx.strokeStyle = "#163d49"; ctx.lineWidth = 3;
  ctx.fillRect(...a, e[0]-a[0],e[1]-a[1]);
  ctx.strokeRect(...a,e[0]-a[0],e[1]-a[1]);
  ctx.setLineDash([6,4]); ctx.strokeStyle = "#ceffe3"; ctx.lineWidth = 2;
  ctx.strokeRect(...a,e[0]-a[0],e[1]-a[1]);
  ctx.restore();
}
function wireData() {
  $("getSection").onclick = downloadSection;
  $("getData").onclick = () => {
    if (state.selected?.type === "case") { $("localData").click(); return; }
    const nearby = state.selected && featureQuery(state.selected);
    openData(nearby || {...(activeQuery || defaultQuery()),bounds:viewBounds()});
  };
  $("closeData").onclick = () => closeData();
  $("queryForm").onsubmit = e => e.preventDefault();
  $("queryForm").oninput = e => {
    if (e.target.id === "qPeriod") return;
    if (e.target.id === "qFrom" || e.target.id === "qTo") $("qPeriod").value = "";
    clearQueryHash(); refreshQuery();
  };
  $("qPeriod").onchange = () => {
    const period = $("qPeriod").value;
    const ranges = {coast:["2023-06-01","2023-06-30"],replay:["2020-08-22","2020-08-29"],
      fish:["2024-06-01","2024-11-30"],latest:[new Date(Date.now()-7*86400000),new Date()].map(d=>d.toISOString().slice(0,10))};
    if (ranges[period]) {
      [$("qFrom").value,$("qTo").value] = ranges[period];
      clearQueryHash(); refreshQuery();
    }
  };
  $("useExtent").onclick = () => {
    fillQuery({...defaultQuery(),...(activeQuery || {}),bounds:viewBounds()});
    clearQueryHash(); refreshQuery();
  };
  $("drawArea").onclick = () => {
    closeData(false);
    setView("map"); clearQueryHash(); areaDrawing = true;
    $("areaHint").hidden = false; $("areaPrompt").textContent = "Select the first corner of your area.";
    $("mapStatus").textContent = $("areaPrompt").textContent + " Arrow keys pan. Enter selects the map center.";
    $("viewport").focus({preventScroll:true});
  };
  $("cancelArea").onclick = () => { cancelArea(); openData(); };
  $("dataResults").onclick = e => {
    const group = currentGroups.find(g => g.key === e.target.closest("button")?.dataset.download);
    if (group) saveBlob(group.create(),`gulf-${group.key}-${activeQuery.from}-${activeQuery.to}.${group.format === "CSV" ? "csv" : "nc"}`);
  };
  $("shareData").onclick = async () => {
    const hash = queryLink(); history.replaceState(null,"",hash);
    const url = location.href;
    $("shareLink").value = url; $("shareWrap").hidden = false; $("shareLink").select();
    try { await navigator.clipboard.writeText(url); $("queryStatus").textContent = "Selection link copied."; }
    catch { $("queryStatus").textContent = "Copy the selection link below."; }
  };
  $("manifestData").onclick = () => {
    const manifest = {selection:activeQuery,collection:state.mode,selection_fragment:queryLink(),products:currentGroups.map(g=>({product:g.key,description:g.detail})),
      spatial_rule:"Inclusive longitude/latitude bounds on station, profile, survey point, port-district centroid or model-cell center.",
      time_rule:"UTC dates inclusive for sensors and model. Survey dates as published. A port-year is included once when the query overlaps it.",
      depth_rule:"Inclusive meters, positive down. Applies only to glider and model.",
      daily_comparison:"Separate arithmetic means over available samples by UTC day and site. No lag correction. Missing samples have blank means and explicit counts.",
      coastal_snapshot_retrieved:C.retrieved,
      coastal_source_requests:coastalRequests(activeQuery),archive_references:dataSources};
    saveBlob(new Blob([JSON.stringify(manifest,null,2)],{type:"application/json"}),"gulf-selection.json");
  };
  $("pythonData").onclick = () => saveBlob(new Blob([coastalPython(coastalRequests(activeQuery))],{type:"text/x-python"}),"gulf_source_requests.py");
  window.addEventListener("hashchange", restoreQuery);
  document.addEventListener("keydown",e => {
    if (e.key !== "Escape" || $("dialog").open) return;
    if (areaDrawing) { cancelArea(); openData(); }
    else if ($("dataDialog").open) closeData();
    else if (!$("sidebar").hidden) setLayers(false,true);
  },true);
}

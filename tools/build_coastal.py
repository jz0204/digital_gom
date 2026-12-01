"""Fetch the published records for the June 2023 Gulf coastal collection."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import base64
import gzip
import json
import math
from pathlib import Path
import re
from urllib.parse import quote, urlencode
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "explorer/data/coastal.json.gz"
START, END = "2023-06-01T00:00:00Z", "2023-07-01T00:00:00Z"
USGS = "https://api.waterdata.usgs.gov/ogcapi/v0/collections"
GCOOS = "https://erddap.gcoos.org/erddap/tabledap/CBI_042"
PORTS = "https://services7.arcgis.com/n1YM8pTrFmm7L4hs/arcgis/rest/services/Principal_Ports/FeatureServer/0"
RIVER_PATH = "https://api.water.usgs.gov/nldi/linked-data/nwissite/USGS-08211000/navigation/DM/flowlines?distance=120&f=json"
BAY_LAYER = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Hydro/MapServer/1"
TOPO = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer"
GAUGES = ["08211000", "07374000", "02359170"]
# Selected USACE Gulf port districts, identified by stable port code.
PORT_CODES = [2417, 2408, 2021, 2224, 2427, 2428, 2253, 2402, 2420, 2255,
              2399, 2397, 2030, 1910, 2251, 2398, 2437, 2441, 2031, 2440,
              2248, 2252, 1995, 2032, 2383, 2436, 2393, 2416]


def fetch(url):
    with urlopen(url, timeout=75) as response:
        return json.load(response)


def gauge(code):
    site = "USGS-" + code
    meta = fetch(f"{USGS}/monitoring-locations/items/{site}?f=json")
    url = USGS + "/continuous/items?" + urlencode(dict(
        f="json", monitoring_location_id=site, parameter_code="00060",
        statistic_id="00011", time=f"{START}/{END}", limit=5000))
    page = url
    samples = {}
    while page:
        result = fetch(page)
        for feature in result["features"]:
            p = feature["properties"]
            t = datetime.fromisoformat(p["time"]).astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
            if not START <= t < END or p["value"] is None:
                continue
            if p["unit_of_measure"] != "ft^3/s" or p["monitoring_location_id"] != site:
                raise ValueError(f"Unexpected source series for {site}")
            value = float(p["value"])
            if math.isfinite(value):
                sample = [t, value, p["approval_status"], ", ".join(p["qualifier"] or [])]
                if t in samples and sample != samples[t]:
                    raise ValueError(f"Ambiguous discharge at {site} {t}")
                samples[t] = sample
        page = next((link["href"] for link in result["links"] if link["rel"] == "next"), None)
    if not samples:
        raise ValueError(f"No discharge at {site}")
    lon, lat = meta["geometry"]["coordinates"][:2]
    return dict(id=site, name=meta["properties"]["monitoring_location_name"],
                lon=lon, lat=lat, source="https://waterdata.usgs.gov/monitoring-location/" + site + "/",
                query=url, rows=sorted(samples.values()))


def estuary():
    variables = ("time,latitude,longitude,depth,sea_water_practical_salinity_1,sal_qc_1_agg,"
                 "sea_surface_temperature_1,sea_surface_temp_qc_1_agg")
    url = GCOOS + ".json?" + quote(variables + f"&time>={START}&time<{END}", safe=",:-")
    table = fetch(url)["table"]
    samples = []
    for t, lat, lon, depth, sal, sq, temp, tq in table["rows"]:
        sal = sal if sq == 1 and sal is not None and math.isfinite(sal) else None
        temp = temp if tq == 1 and temp is not None and math.isfinite(temp) else None
        if sal is not None or temp is not None:
            samples.append([t, depth, sal, temp])
    if not samples:
        raise ValueError("No passing estuary observations")
    return dict(id="CBI_042", name="Nueces Delta 2", lon=lon, lat=lat, source=GCOOS + ".html",
                query=url, rows=sorted(samples, key=lambda row: row[0]))


def ports():
    meta = fetch(PORTS + "?f=json")
    year = int(re.search(r"CY\s+(\d{4})", meta["description"]).group(1))
    if year != 2023:
        raise ValueError(f"The public port service now describes {year}. Retain the archived 2023 collection.")
    query = PORTS + "/query?" + urlencode(dict(
        where="PORT IN (" + ",".join(map(str, PORT_CODES)) + ")",
        outFields="PORT,PORTNAME,RANK,TOTAL,DOMESTIC,FOREIGN_,IMPORTS,EXPORTS",
        returnGeometry="false", returnCentroid="true", outSR=4326, f="json"))
    result = fetch(query)
    items = []
    for feature in result["features"]:
        p, xy = feature["attributes"], feature["centroid"]
        items.append(dict(id=str(p["PORT"]), name=p["PORTNAME"], rank=p["RANK"],
                          lon=xy["x"], lat=xy["y"], total=p["TOTAL"], domestic=p["DOMESTIC"],
                          foreign=p["FOREIGN_"], imports=p["IMPORTS"], exports=p["EXPORTS"]))
    if {int(p["id"]) for p in items} != set(PORT_CODES):
        raise ValueError("Incomplete response for the selected port districts")
    return dict(year=year, source=PORTS, query=query, items=sorted(items, key=lambda p: p["name"]))


def hydrography():
    query = BAY_LAYER + "/query?" + urlencode(dict(
        where="MTFCC='H2051' AND BASENAME IN ('Nueces','Corpus Christi','Redfish')",
        geometry="-98.05,27.55,-96.90,28.23", geometryType="esriGeometryEnvelope",
        spatialRel="esriSpatialRelIntersects", inSR=4326, outSR=4326,
        outFields="NAME", maxAllowableOffset=0.0005, geometryPrecision=5, f="geojson"))
    bays = fetch(query)
    rings = []
    for f in bays["features"]:
        geo = f["geometry"]
        polygons = [geo["coordinates"]] if geo["type"] == "Polygon" else geo["coordinates"]
        rings.extend(polygons)
    lines = []
    for f in fetch(RIVER_PATH)["features"]:
        geo = f["geometry"]
        paths = [geo["coordinates"]] if geo["type"] == "LineString" else geo["coordinates"]
        lines.extend([[[round(x, 5), round(y, 5)] for x, y, *_ in path] for path in paths])
    if not lines or not rings:
        raise ValueError("Missing Nueces hydrography")
    params = dict(bbox="-98.9,26.95,-96.15,28.9", bboxSR=4326, imageSR=4326,
                  size="1632,1156", format="jpg", f="pjson")
    image_request = TOPO + "/export?" + urlencode(params)
    image = fetch(image_request)
    extent = image["extent"]
    if extent["spatialReference"]["wkid"] != 4326:
        raise ValueError("Unexpected map reference system")
    with urlopen(image["href"], timeout=50) as response:
        jpg = response.read()
    if not jpg.startswith(b"\xff\xd8"):
        raise ValueError("Invalid topographic image")
    topo = dict(image=base64.b64encode(jpg).decode(), source=TOPO, query=image_request,
                attribution=fetch(TOPO + "?f=json")["copyrightText"],
                bounds=[extent[k] for k in ("xmin","ymin","xmax","ymax")])
    return dict(river=lines, bays=rings, riverSource=RIVER_PATH, baySource=query, topo=topo)


def main():
    with ThreadPoolExecutor(max_workers=3) as pool:
        port_result, estuary_result, hydro = pool.submit(ports), pool.submit(estuary), pool.submit(hydrography)
        gauges = list(pool.map(gauge, GAUGES))
        data = dict(start=START, endExclusive=END, retrieved=datetime.now(timezone.utc).date().isoformat(),
                    gauges=gauges, estuary=estuary_result.result(), ports=port_result.result(), hydro=hydro.result())
    payload = json.dumps(data, separators=(",", ":"), allow_nan=False).encode()
    dest = DEST.with_suffix(".tmp")
    dest.write_bytes(gzip.compress(payload, mtime=0))
    dest.replace(DEST)
    print(f"Saved {sum(len(p['rows']) for p in gauges)} discharge readings, "
          f"{len(data['estuary']['rows'])} estuary timestamps and {len(data['ports']['items'])} ports.")


if __name__ == "__main__":
    main()

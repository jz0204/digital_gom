"""Serve Gulf Explorer and relay the public feeds for its named observation sites."""
import argparse
from datetime import datetime, timedelta, timezone
from functools import partial
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import math
from pathlib import Path
from threading import Lock
from time import monotonic
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
RIVERS = ("USGS-08211000", "USGS-07374000", "USGS-02359170")
STATION_IDS = ("8771450", "8761724", "8729840", "8724580", "CBI_042", *RIVERS)
LOCKS = {station: Lock() for station in STATION_IDS}
CACHE = {}


def collect(station):
    if station in RIVERS:
        start = (datetime.now(timezone.utc) - timedelta(days=2)).date().isoformat() + "T00:00:00Z"
        params = dict(f="json", monitoring_location_id=station, parameter_code="00060",
                      statistic_id="00011", time=start + "/..", limit=2000)
        url = "https://api.waterdata.usgs.gov/ogcapi/v0/collections/continuous/items?" + urlencode(params)
        with urlopen(url, timeout=12) as response:
            features = json.load(response)["features"]
        rows = []
        for feature in features:
            p = feature["properties"]
            if p["monitoring_location_id"] != station or p["unit_of_measure"] != "ft^3/s" or p["value"] is None:
                continue
            value = float(p["value"])
            if math.isfinite(value):
                t = datetime.fromisoformat(p["time"]).astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
                rows.append([t, value, p["approval_status"], ", ".join(p["qualifier"] or [])])
    elif station == "CBI_042":
        since = (datetime.now(timezone.utc) - timedelta(days=7)).strftime("%Y-%m-%d")
        url = ("https://erddap.gcoos.org/erddap/tabledap/CBI_042.json?"
               "time,sea_surface_temperature_1,sea_surface_temp_qc_1_agg&time%3E="
               + since + "T00:00:00Z")
        with urlopen(url, timeout=10) as response:
            table = json.load(response)["table"]["rows"]
        rows = [[t, v, "pass"] for t, v, flag in table
                if flag == 1 and v is not None and math.isfinite(v)]
    else:
        params = dict(station=station, datum="MLLW", time_zone="gmt", units="metric",
                      format="json", product="water_level", date="recent")
        url = "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?" + urlencode(params)
        with urlopen(url, timeout=10) as response:
            data = json.load(response)["data"]
        rows = [[r["t"].replace(" ", "T") + ":00Z", float(r["v"]), r.get("q", "")]
                for r in data if r.get("v") and math.isfinite(float(r["v"]))]
    if not rows:
        raise ValueError("No usable samples")
    return sorted(rows, key=lambda r: r[0])


def latest(station):
    with LOCKS[station]:
        cached = CACHE.get(station)
        if cached and monotonic() - cached[0] < 300:
            return cached[1]
        result = collect(station)
        CACHE[station] = (monotonic(), result)
        return result


class AtlasHandler(BaseHTTPRequestHandler):
    def __init__(self, *args, html, **kwargs):
        self.html = html
        super().__init__(*args, **kwargs)

    def respond(self, status, mime, content):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(content)

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path in ("/", "/index.html"):
            self.respond(HTTPStatus.OK, "text/html; charset=utf-8", self.html)
            return
        if url.path != "/api/readings":
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        station = parse_qs(url.query).get("id", [""])[0]
        if station not in LOCKS:
            self.send_error(HTTPStatus.BAD_REQUEST, "Unknown station")
            return
        try:
            rows = latest(station)
        except (HTTPError, URLError, TimeoutError, ValueError, KeyError, OSError):
            self.respond(HTTPStatus.BAD_GATEWAY, "application/json", b'{"error":"Provider unavailable"}')
            return
        payload = json.dumps({"id": station, "rows": rows}, allow_nan=False).encode()
        self.respond(HTTPStatus.OK, "application/json", payload)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=4173)
    parser.add_argument("--bind", default="127.0.0.1")
    args = parser.parse_args()
    html = (ROOT / "index.html").read_bytes().replace(
        b"<head>", b'<head><meta name="gulf-sensor-relay" content="./api/readings">', 1)
    handler = partial(AtlasHandler, html=html)
    with ThreadingHTTPServer((args.bind, args.port), handler) as server:
        print(f"Gulf Explorer available on {args.bind}:{args.port}", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()

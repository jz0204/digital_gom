"""Assemble the portable atlas from public subsets. Run from any directory."""
import argparse
import base64
import csv
import gzip
import io
import json
import math
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote, urlencode
from urllib.request import urlopen

import numpy as np
import pandas as pd
from PIL import Image
from scipy.io import netcdf_file
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "explorer" / "data"
ERD = "https://coastwatch.pfeg.noaa.gov/erddap/griddap/"
HYCOM = "https://ncss.hycom.org/thredds/ncss/grid/GOMu0.04/expt_90.1m000/data/hindcasts/2020"
GLIDER = "https://gliders.ioos.us/erddap/tabledap/Stommel-20200813T1200.csv"
FISH = "https://raw.githubusercontent.com/fish-pace/2026-proj-hypoxia-zones/0992ad755376c79b3fae8d50e28c8bdafbbd44f6/data/inSitu_data/seamap_with_species.csv"
TRACK = "https://www.nhc.noaa.gov/data/hurdat/hurdat2-1851-2024-040425.txt"
COOPS = "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter"
CBI = "https://erddap.gcoos.org/erddap/tabledap/CBI_042.csv"
STATIONS = {"8771450": "Galveston Pier 21", "8761724": "Grand Isle", "8729840": "Pensacola", "8724580": "Key West"}
FIELDS = ["water_temp", "salinity", "water_u", "water_v"]
DAYS = list(range(22, 30))


def cached(cache, name, url):
    dest = cache / name
    if not dest.exists():
        with urlopen(url, timeout=140) as response:
            payload = response.read()
        if not payload:
            raise ValueError(f"Empty response for {name}")
        tmp = dest.with_suffix(dest.suffix + ".part")
        tmp.write_bytes(payload)
        os.replace(tmp, dest)
    return dest


def table_url(base, query):
    return base + "?" + quote(query, safe=",:-()")


def encoded(values):
    return base64.b64encode(np.ascontiguousarray(values, dtype="<i2").tobytes()).decode()


def rounded(x, n=3):
    return round(float(x), n) if pd.notna(x) and math.isfinite(float(x)) else None


def terrain(cache):
    path = cached(cache, "basemap.csv", table_url(ERD+"etopo180.csv", "altitude[(12):2:(38)][(-108):2:(-70)]"))
    df = pd.read_csv(path, skiprows=[1])
    grid = df.pivot(index="latitude", columns="longitude", values="altitude").sort_index(ascending=False)
    z = grid.to_numpy(dtype=float)
    # Hypsometric tint and illumination in geographic north-up orientation.
    sea = [-6500,-4200,-3200,-2200,-1200,-500,-200,-50,0]
    colors = ["#07182f","#102640","#14324d","#194561","#205d76","#2c7889","#469899","#66b2a5","#9ccbb6"]
    def tint(values, stops, palette):
        rgb = [[int(c[k:k+2],16) for k in (1,3,5)] for c in palette]
        return np.stack([np.interp(values,stops,np.array(rgb)[:,i]) for i in range(3)],axis=-1)
    pixels = tint(z,sea,colors)
    dry = z>=0
    pixels[dry] = tint(z[dry],[0,150,600,1500,3500],["#d6d8be","#c2c8ae","#b2b89f","#9fa68e","#ddd3bb"])
    dy,dx = np.gradient(gaussian_filter(z,.8))
    light = np.clip(1+(dx*.62+dy*.78)/480,.66,1.31)
    pixels *= light[...,None]
    # Thin bathymetric contours at fixed intervals.
    bands = np.digitize(z, [-4000,-3500,-3000,-2500,-2000,-1500,-1000,-500,-200,-100])
    contours = (bands != np.roll(bands,1,axis=0)) | (bands != np.roll(bands,1,axis=1))
    contours[[0,-1],:] = False
    contours[:,[0,-1]] = False
    pixels[contours & ~dry] = pixels[contours & ~dry]*.83 + 4
    image = Image.fromarray(np.uint8(np.clip(pixels,0,255)))
    buf = io.BytesIO()
    image.save(buf,format="PNG")
    return dict(w=z.shape[1],h=z.shape[0],bounds=[-108,12,-70,38],z=encoded(z),image=base64.b64encode(buf.getvalue()).decode())


def model_day(cache, day):
    query = dict(north=31,south=18,west=-98,east=-80,horizStride=8,vertStride=3,time=f"2020-08-{day}T12:00:00Z",accept="netcdf")
    url = HYCOM+"?"+urlencode([("var",k) for k in FIELDS]+list(query.items()))
    path = cached(cache, f"hycom-{day}.nc", url)
    with netcdf_file(path,mmap=False) as ds:
        stamp = datetime(2000,1,1)+timedelta(hours=float(ds.variables["time"][0]))
        if stamp != datetime(2020,8,day,12):
            raise ValueError(f"Unexpected model timestamp {stamp}")
        vals = {k:encoded(ds.variables[k].data[0]) for k in FIELDS}
        meta = {k:[float(v) for v in ds.variables[k][:]] for k in ("lon","lat","depth")}
        meta["packing"] = {k:[float(ds.variables[k].scale_factor),float(ds.variables[k].add_offset),int(ds.variables[k]._FillValue)] for k in FIELDS}
    return meta, vals


def satellite(cache):
    path=cached(cache,"sst.csv",table_url(ERD+"ncdcOisst21Agg_LonPM180.csv","sst[(2020-08-22):1:(2020-08-29)][0][(18):1:(31.5)][(-98.5):1:(-80)]"))
    df=pd.read_csv(path,skiprows=[1])
    frames=[]
    for stamp,g in df.groupby("time",sort=True):
        grid=g.pivot(index="latitude",columns="longitude",values="sst")
        frames.append(encoded(np.nan_to_num(np.rint(grid.values*100),nan=-32768)))
    assert len(frames)==len(DAYS)
    return dict(lon=grid.columns.tolist(),lat=grid.index.tolist(),frames=frames)


def glider(cache):
    query="profile_id,time,latitude,longitude,depth,temperature,salinity,qartod_temperature_primary_flag,qartod_salinity_primary_flag&time>=2020-08-22T00:00:00Z&time<2020-08-30T00:00:00Z&depth>=0"
    df=pd.read_csv(cached(cache,"glider.csv",table_url(GLIDER,query)),skiprows=[1])
    out=[]
    for pid,g in df.groupby("profile_id",sort=False):
        g=g.dropna(subset=["depth","latitude","longitude"]).sort_values("depth")
        if g.empty: continue
        samples=[]
        for r in g.itertuples():
            t=rounded(r.temperature) if r.qartod_temperature_primary_flag==1 else None
            s=rounded(r.salinity) if r.qartod_salinity_primary_flag==1 else None
            if t is not None or s is not None: samples.append([rounded(r.depth,1),t,s])
        if samples:
            row=g.iloc[0]
            out.append(dict(id=int(pid),time=row.time,lon=rounded(row.longitude,5),lat=rounded(row.latitude,5),samples=samples))
    return sorted(out,key=lambda x:x["time"])


def fisheries(cache):
    df=pd.read_csv(cached(cache,"fish.csv",FISH))
    df=df[df.Longitude.between(-99,-79)&df.Latitude.between(18,32)].copy()
    bio=df.filter(regex=r"^BIO_")
    positives=bio.gt(0).sum(axis=1).where(bio.notna().any(axis=1))
    out=[]
    for i,r in df.iterrows():
        out.append(dict(id=int(r.STATIONID),cruise=int(r.CRUISEID),date=pd.to_datetime(r.Loc_date).date().isoformat(),lon=rounded(r.Longitude,4),lat=rounded(r.Latitude,4),minutes=rounded(r.MIN_FISH),entries=rounded(positives[i],0)))
    return out


def storm(cache):
    out=[]
    active=False
    for line in cached(cache,"hurdat.txt",TRACK).read_text().splitlines():
        fields=[x.strip() for x in line.split(",")]
        if fields[0].startswith(("AL","EP","CP")):
            active=fields[0]=="AL132020"
        elif active and "20200822"<=fields[0]<="20200829":
            day=datetime.strptime(fields[0]+fields[1],"%Y%m%d%H%M")
            out.append([day.strftime("%Y-%m-%dT%H:%M:%SZ"),-float(fields[5][:-1]),float(fields[4][:-1]),int(fields[6]),fields[3]])
    return out


def stations(cache):
    now=datetime.now(timezone.utc)
    out=[]
    for sid,name in STATIONS.items():
        params=dict(station=sid,datum="MLLW",time_zone="gmt",units="metric",format="json")
        def read(extra,key):
            url=COOPS+"?"+urlencode(dict(params,**extra))
            d=json.loads(cached(cache,sid+key+".json",url).read_text())
            if "metadata" not in d: raise ValueError(d)
            rows=[[r["t"].replace(" ","T")+":00Z",rounded(float(r["v"])),r.get("q","") ] for r in d["data"] if r.get("v")]
            return d["metadata"],rows
        meta,hist=read(dict(product="hourly_height",begin_date="20200822",end_date="20200829"),"-hist")
        _,recent=read(dict(product="water_level",date="recent"),now.strftime("-%Y%m%d%H"))
        out.append(dict(id=sid,name=name,lon=float(meta["lon"]),lat=float(meta["lat"]),source="NOAA CO-OPS",unit="m MLLW",variable="Water level",history=hist,recent=recent))
    date=(now-timedelta(days=2)).strftime("%Y-%m-%d")
    query=f"time,latitude,longitude,sea_surface_temperature_1,sea_surface_temp_qc_1_agg&time>={date}T00:00:00Z"
    path=cached(cache,now.strftime("cbi-%Y%m%d%H.csv"),table_url(CBI,query))
    df=pd.read_csv(path,skiprows=[1])
    values=[[r.time,rounded(r.sea_surface_temperature_1),"pass"] for r in df.itertuples() if r.sea_surface_temp_qc_1_agg==1 and pd.notna(r.sea_surface_temperature_1)]
    out.append(dict(id="CBI_042",name="Nueces Delta 2",lon=-97.5696,lat=27.8888,source="GCOOS · CBI",variable="Water temperature",unit="°C",history=[],recent=values))
    return out


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache",type=Path,required=True)
    cache=parser.parse_args().cache
    cache.mkdir(parents=True,exist_ok=True)
    with ThreadPoolExecutor(max_workers=2) as pool:
        models=list(pool.map(lambda day:model_day(cache,day),DAYS))
    atlas=dict(terrain=terrain(cache),model=dict(**models[0][0],frames=[v for _,v in models]),
               dates=[f"2020-08-{day}T12:00:00Z" for day in DAYS],sst=satellite(cache),
               glider=glider(cache),fish=fisheries(cache),storm=storm(cache),stations=stations(cache))
    DATA.mkdir(exist_ok=True)
    output=DATA/"atlas.json.gz"
    packed=json.dumps(atlas,separators=(",",":"),allow_nan=False).encode()
    output.with_suffix(".tmp").write_bytes(gzip.compress(packed,mtime=0))
    output.with_suffix(".tmp").replace(output)
    print(f"Packaged {len(atlas['glider'])} profiles, {len(atlas['fish'])} survey stations and {len(DAYS)} model days.")

if __name__=="__main__":
    main()

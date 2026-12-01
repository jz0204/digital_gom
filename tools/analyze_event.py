"""Reproduce Gulf Explorer's field notes from the exact arrays distributed in the viewer."""
import base64
from collections import defaultdict
import gzip
import json
from pathlib import Path

import numpy as np

ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT/"explorer"/"data"


def field(model, day, key):
    scale,offset,fill=model["packing"][key]
    raw=np.frombuffer(base64.b64decode(model["frames"][day][key]),dtype="<i2")
    values=np.where(raw==fill,np.nan,raw*scale+offset)
    return values.reshape(len(model["depth"]),len(model["lat"]),len(model["lon"]))


def draw_figure(summary):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    bins=summary["bins"]
    fig,ax=plt.subplots(figsize=(7.2,3.65))
    fig.subplots_adjust(left=.18,right=.88,top=.88,bottom=.21)
    values=[b["bias"] for b in bins]
    y=np.arange(len(bins))
    ax.barh(y,values,height=.58,color=["#147b78" if v<0 else "#bb683f" for v in values])
    ax.axvline(0,color="#425f64",linewidth=.9)
    ax.set_yticks(y,[str(b["lo"])+"–"+str(b["hi"])+" m" for b in bins])
    ax.invert_yaxis()
    ax.set_xlim(-.32,.67)
    ax.set_xlabel("HYCOM minus glider temperature (°C)")
    ax.set_title("Temperature agreement along the Stommel track",loc="left",fontsize=13,weight="bold",color="#183d48")
    for i,v in enumerate(values):
        ax.text(v+(.014 if v>=0 else -.014),i,f"{v:+.2f}",va="center",ha="left" if v>=0 else "right",fontsize=9)
    ax.grid(axis="x",alpha=.18)
    ax.set_axisbelow(True)
    for sp in ["top","right","left"]: ax.spines[sp].set_visible(False)
    ax.tick_params(axis="both",length=0,pad=5)
    fig.text(.18,.035,"August 22–29, 2020  ·  Median of within-profile median differences",fontsize=8,color="#44626b")
    fig.savefig(ROOT/"research"/"glider-model-comparison.png",dpi=160)
    plt.close(fig)


def main():
    a=json.loads(gzip.decompress((DATA/"atlas.json.gz").read_bytes()))
    model=a["model"]
    depths=np.array(model["depth"])
    bins=[(0,25),(25,75),(75,150),(150,300),(300,500),(500,800)]
    metrics=[defaultdict(list) for _ in bins]
    sat_errors=[]
    center_distances=[]
    track_times=np.array([np.datetime64(row[0][:-1],"s").astype(float) for row in a["storm"]])
    track_xy=np.array([[r[1],r[2]] for r in a["storm"]])
    hours=[]
    distances=[]
    days=defaultdict(list)
    for p in a["glider"]:
        i=next(i for i,t in enumerate(a["dates"]) if t[:10]==p["time"][:10])
        stamp=np.datetime64(p["time"][:-1],"s").astype(float)
        if track_times[0]<=stamp<=track_times[-1]:
            lon,lat=[np.interp(stamp,track_times,track_xy[:,k]) for k in (0,1)]
            dlat,dlon=np.radians([p["lat"]-lat,p["lon"]-lon])
            hav=np.sin(dlat/2)**2+np.cos(np.radians(lat))*np.cos(np.radians(p["lat"]))*np.sin(dlon/2)**2
            center_distances.append((2*6371.0088*np.arcsin(np.sqrt(hav)),p["time"]))
        near_surface=[t for z,t,_ in p["samples"] if z<=10 and t is not None]
        sat=a["sst"]
        sx=np.abs(np.array(sat["lon"])-p["lon"]).argmin()
        sy=np.abs(np.array(sat["lat"])-p["lat"]).argmin()
        sat_raw=np.frombuffer(base64.b64decode(sat["frames"][i]),dtype="<i2").reshape(len(sat["lat"]),len(sat["lon"]))[sy,sx]
        if near_surface and sat_raw!=-32768:
            sat_errors.append(float(sat_raw)*.01-np.median(near_surface))
        x=np.abs(np.array(model["lon"])-p["lon"]).argmin()
        y=np.abs(np.array(model["lat"])-p["lat"]).argmin()
        profile=field(model,i,"water_temp")[:,y,x]
        distances.append(111.195*np.hypot((model["lon"][x]-p["lon"])*np.cos(np.radians(p["lat"])),model["lat"][y]-p["lat"]))
        hours.append(abs((np.datetime64(p["time"][:-1])-np.datetime64(a["dates"][i][:-1]))/np.timedelta64(1,"h")))
        matches=[[] for _ in bins]
        for z,t,_ in p["samples"]:
            if t is None or z<depths[0] or z>depths[-1]: continue
            upper=int(np.searchsorted(depths,z,side="right"))
            if upper>=len(depths): continue
            lower=upper-1
            if not np.isfinite(profile[lower:upper+1]).all(): continue
            m=float(np.interp(z,depths[lower:upper+1],profile[lower:upper+1]))
            for j,(lo,hi) in enumerate(bins):
                if lo<=z<hi:
                    matches[j].append([t,m,m-t,abs(m-t)])
                    break
        for j,points in enumerate(matches):
            if not points: continue
            mid=np.median(points,axis=0)
            for k,v in zip(("obs","model","bias","abs"),mid):
                metrics[j][k].append(v)
            if j==0: days[i].append(float(mid[0]))
    results=[]
    for limits,stats in zip(bins,metrics):
        if stats:
            results.append(dict(lo=limits[0],hi=limits[1],n=len(stats["obs"]),**{k:round(float(np.median(v)),2) for k,v in stats.items()}))
    fish=a["fish"]
    n30=sum(p["minutes"]==30 for p in fish)
    usable=sum(p["entries"] is not None for p in fish)
    seasons=[]
    for label, months in [("June–July", {"06","07"}), ("October–November", {"10","11"})]:
        subset=[p for p in fish if p["date"][5:7] in months]
        comparable=[p["entries"] for p in subset if p["minutes"]==30 and p["entries"] is not None]
        seasons.append(dict(label=label, stations=len(subset), complete=len(comparable),
                            codesMedian=float(np.median(comparable))))
    closest=min(center_distances)
    summary=dict(closestKm=round(closest[0],1),closestTime=closest[1],trackMatches=len(center_distances),
                 satMatches=len(sat_errors),satBias=round(float(np.median(sat_errors)),2) if sat_errors else None,
                 minTempDepth=min(s[0] for p in a["glider"] for s in p["samples"] if s[1] is not None),
                 seasons=seasons,profiles=len(a["glider"]),samples=sum(len(p["samples"]) for p in a["glider"]),bins=results,
                 medianKm=round(float(np.median(distances)),1),maxHours=round(max(hours),1),fish=len(fish),tows30=n30,usable=usable,
                 daily=[dict(day=a["dates"][i][:10],n=len(v),temp=round(float(np.median(v)),2)) for i,v in sorted(days.items())])
    (DATA/"findings.json").write_text(json.dumps(summary,indent=2,allow_nan=False)+"\n")
    draw_figure(summary)
    print(json.dumps(summary,indent=2,allow_nan=False))

if __name__=="__main__":
    main()

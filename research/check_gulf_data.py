"""Reproduce the field-data checks in the Gulf of Mexico project brief.

Run with Python 3, NumPy and pandas. The six versioned public CSV/text files
are read into memory from GitHub. No registration or output directory is needed.
"""
from io import BytesIO
from urllib.request import urlopen

import numpy as np
import pandas as pd


FIELD = (
    "https://raw.githubusercontent.com/fish-pace/2026-proj-hypoxia-zones/"
    "0992ad755376c79b3fae8d50e28c8bdafbbd44f6/data/"
)
HEAT = (
    "https://raw.githubusercontent.com/GCOOS/HoustonGalvestonHeat/"
    "643ede4cf092284bf3c2c8a34fefc034a0a062d5/01Data/ValidationDatasets/"
)


def read_table(url, **kwargs):
    with urlopen(url, timeout=60) as response:
        return pd.read_csv(BytesIO(response.read()), **kwargs)


def local_km(casts):
    # Local equirectangular projection, origin 92 W, 28 N, reference latitude 29 N.
    return np.column_stack((
        (casts.longitude + 92) * 111.195 * np.cos(np.deg2rad(29)),
        (casts.latitude - 28) * 111.195,
    ))


def oxygen_check():
    casts = read_table(FIELD + "inSitu_data/usm_hypoxia_casts_2026-01-27.csv")
    casts["year"] = pd.to_datetime(casts.start_time_utc, utc=True).dt.year
    casts = casts.dropna(subset=["latitude", "longitude", "do_at_max_depth_mgl"])
    casts["low"] = casts.do_at_max_depth_mgl < 2.0
    print("Deepest sampled oxygen < 2 mg/L, by cast year")
    print(casts.groupby("year").low.agg(["sum", "count"]))

    training = casts.loc[casts.year == 2024].copy()
    held_out = casts.loc[casts.year == 2025].copy()
    training[["x", "y"]] = local_km(training)
    # Give occupied 5 km cells equal weight when computing the local prediction.
    # Repeated visits within one cell first contribute to its own event rate.
    bins = np.floor(training[["x", "y"]] / 5).astype(int)
    cells = training.groupby([bins.x, bins.y])[["x", "y", "low"]].mean()
    xy = local_km(held_out)
    distance = np.linalg.norm(xy[:, None] - cells[["x", "y"]].to_numpy(), axis=2)
    neighbors = np.argsort(distance, axis=1)[:, :3]
    local_prob = cells.low.to_numpy()[neighbors].mean(axis=1)
    target = held_out.low.to_numpy(dtype=float)
    constant = training.low.mean()
    print(f"Training cells: {len(cells)}")
    print(f"Brier score, constant 2024 cast prevalence: {np.mean((constant - target) ** 2):.3f}")
    print(f"Brier score, three nearest 2024 cells: {np.mean((local_prob - target) ** 2):.3f}")
    to_cast = np.linalg.norm(xy[:, None] - local_km(training), axis=2).min(axis=1)
    print(f"2025 casts farther than 25 km from any 2024 cast: {(to_cast > 25).sum()}")

    for name in ["LSU", "NOAA"]:
        filename = f"sat_matchups/Unique_PACE_matchups_{name}_Hypoxia_2024_2025.csv"
        pairs = read_table(FIELD + filename)
        print(f"{name}: {len(pairs)} matchups, {pairs.site_id.nunique()} site IDs, "
              f"{pairs.imageName.nunique()} distinct satellite images")
    return casts


def heat_check():
    window = slice("2017-03-23", "2017-04-05")
    buoy = read_table(HEAT + "Buoys/42035h2017.txt", sep=r"\s+", skiprows=[1])
    utc = pd.to_datetime(dict(year=buoy["#YY"], month=buoy.MM, day=buoy.DD,
                              hour=buoy.hh, minute=buoy.mm), utc=True)
    buoy.index = utc.dt.tz_convert("America/Chicago")
    water = buoy.WTMP.replace(999.0, np.nan).resample("h").median()
    columns = {"Buoy 42035 water": water.loc[window]}
    stations = {
        "Galveston air": "Galveston/GHCNh_USW00012923_2017.psv",
        "Houston air": "HoustonIntercontl/GHCNh_USW00012960_2017.psv",
    }
    for name, filename in stations.items():
        df = read_table(HEAT + "WeatherStations/" + filename, sep="|",
                        usecols=["DATE", "temperature", "temperature_Quality_Code"],
                        dtype={"temperature_Quality_Code": str})
        df = df.loc[df.temperature_Quality_Code.isin(["1", "5"])].copy()
        df.index = pd.to_datetime(df.DATE, utc=True).dt.tz_convert("America/Chicago")
        columns[name] = df.temperature.resample("h").median().loc[window]
    hourly = pd.DataFrame(columns)
    print("Hourly medians, degrees Celsius")
    print(hourly.agg(["count", "min", "max"]).to_string())
    print(f"Hours with all three records: {len(hourly.dropna())}/{len(hourly)}")
    print("March 31 hourly-observation ranges")
    print(hourly.loc["2017-03-31"].agg(["min", "max"]).to_string())
    return hourly


if __name__ == "__main__":
    oxygen_check()
    heat_check()

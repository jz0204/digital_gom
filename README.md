# Gulf Explorer

Gulf Explorer is an interactive map and 3D ocean atlas of the Gulf of Mexico. Compare USGS river flow with GCOOS estuary measurements, draw a cross-section through the water column, or select an area to download its observations and model data.

![Gulf Explorer’s opening map shows the deep central basin, shallow continental shelves, and river, estuary and port markers along the U.S. Gulf Coast.](research/gulf-map-preview.png)

On the opening map, select a triangle for river discharge, a square for the Nueces Delta sensor, or a diamond for annual port cargo. **Get data here** opens the area and date filters. [Run the atlas](#run-the-atlas) · [See the 3D cutaway](#cut-through-the-3d-gulf) · [Data sources](#data-and-research)

## Run the atlas

From the repository root, start the Python server. It uses only the standard library.

```sh
python tools/serve.py
```

Open `http://127.0.0.1:4173/` in your browser. Choose **Latest coastal observations** for the eight USGS, GCOOS and NOAA feeds. Select a station to see its observation time and quality flag. The server caches provider responses for five minutes. During an outage, the viewer shows the last saved reading or explains that none is available.

For offline use, choose **Download raw file** on GitHub and open the saved `index.html` in your browser. The file includes the historical replay, station snapshots, field notes, and data exports. A static server can serve the same file. Live refresh from a static page depends on each provider’s browser access policy. [Portable viewer file](index.html)

## Cut through the 3D Gulf

Choose **Hurricane Laura · 2020 replay → 3D basin → Cut basin**. Drag to orbit the shelf and slope. The cut face shows how water temperature changes with depth in the Hybrid Coordinate Ocean Model (HYCOM).

![Oblique 3D cutaway of the Gulf showing seafloor relief, an A–B temperature section through the water, and the storm track above.](research/gulf-basin-cut.png)

*Atlas export from August 28, 2020 at 12:00 UTC. The seafloor uses 32× vertical exaggeration. The separate temperature scale runs from 4 to 32 °C.*

### Compare a cross-section with glider observations

Choose **Section → Draw transect** and click two points on the map. This 681 km line runs from the Texas shelf into the deep Gulf. The chart follows the same line from left to right. Its colors show modeled temperature, and its outlined points show measurements from the Texas A&M *Stommel* glider within 25 km of the section on the same UTC day.

![A line from the Texas shelf into the Gulf is linked to a temperature-by-depth chart below the map. A cursor crosses a column of glider samples about 252 km along the line.](research/gulf-water-column.png)

*August 26, 2020. At the cursor, HYCOM gives 11.95 °C at 412 m. Select **Section CSV** to download the model values and nearby glider samples with their source coordinates, depths, and times.*

<details>
<summary>Watch the eight-day Hurricane Laura surface replay (animated GIF)</summary>

![Eight daily maps from August 22 through 29, 2020 showing changing Gulf surface temperatures and Hurricane Laura’s track advancing toward Louisiana.](research/laura-surface-replay.gif)

Each frame shows one day of NOAA’s sea surface temperature analysis (OISST). The orange line follows the National Hurricane Center’s best track through the selected time. To inspect a day yourself, open **Surface → Layers → Surface temperature** in the Laura replay and use the date slider.

</details>

## How the river, Gulf and economy connect

Choose **Coastal connections · 2023 → Explore Nueces estuary** to follow the Nueces River from the USGS gauge near Mathis to the GCOOS sensor in the delta. The port diamond locates the Corpus Christi reporting district on the USGS topographic map. [USGS The National Map](https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer)

![Map of the Nueces River, its delta sensor and the Corpus Christi port district. The June 15 inspector shows separate plots for upstream flow and delta salinity.](research/nueces-coastal-map.png)

*On June 15, 2023, the upstream gauge averaged 354.32 ft³/s across 93 readings. The delta sensor averaged 1.52 on the practical salinity scale across 23 readings. The cargo figure below the charts covers the full calendar year.*

An estuary manager can ask how the salinity measured in the Nueces Delta varied as discharge changed upstream near Mathis. Both instruments have UTC timestamps. Their published locations are about 33 km apart in a straight line. In June 2023, the gauge supplied 2,823 instantaneous flow readings. The delta sensor supplied 585 passing salinity readings and 614 passing temperature readings. Flow and salinity overlap on 26 of the 30 days. Open the daily table and select June 30 to inspect a day with flow and a gap in salinity. Tides, diversions, wind, and water travel time can all affect this comparison.

The nearby Corpus Christi port district handled **189,775,751 tons** in calendar 2023. Its annual total describes economic activity in the same region. It appears once in the port export for any overlapping time window. The separate SEAMAP layer records the date, location, and effort of each 2024 tow. A study of habitat and catch would pair those tows with ocean conditions from the survey year and verified species metadata. These three scales support different questions about physical conditions, economic activity, and biological sampling.

| Data | How the atlas gets it | How the atlas links it |
|---|---|---|
| USGS instantaneous river discharge | Request the three monitoring locations and parameter 00060 from the Water Data OGC API. Retain timestamps, native units, approval status and qualifiers. | A river gauge is a point. The curated Nueces comparison uses the upstream gauge in the same river system. |
| GCOOS estuary salinity and temperature | Query selected variables and times through ERDDAP. Retain each variable only where its own aggregate QARTOD flag equals 1. | Compute an arithmetic mean per site, variable and UTC day. The paired table retains independent sample counts and blanks for missing means. |
| USACE port cargo | Query the published Principal Ports feature service by stable port code. Save tonnage components, reporting year, and district centroid. | Include a district if its centroid falls within the requested area and its reporting year overlaps the date filter. The annual statistic stays at district level. |
| SEAMAP fisheries survey | Read the versioned survey extract, keeping source station and cruise identifiers. | Select individual tows by coordinates and published survey date. |

The atlas keeps a compact copy of each source for offline use. It performs spatial filtering and time matching when someone requests a subset. Current sensor readings refresh independently through a cached relay. A port reporting-year update and a new model archive can follow their own release schedules. Provider requests and selection rules accompany the downloadable data. **Python requests for coastal sources** downloads a standard-library script that fetches the native USGS, GCOOS and USACE responses for the selected sites and times. The local map uses the published downstream mainstem and bay outlines to locate the instruments. [USGS NLDI](https://api.water.usgs.gov/nldi/) · [Census TIGERweb hydrography](https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Hydro/MapServer)

## Map controls and exports

- **Coastal connections.** Select a river triangle, estuary square, or port diamond. The bottom legend identifies each symbol. Open **Layers → Browse features** to select the same records with a keyboard. The Nueces comparison uses two individually scaled charts and a daily values table.
- **Get data here.** Use the map extent, draw opposite corners, or type geographic bounds. Dates are inclusive. Depth filters apply to the glider and the model. Sensors, paired daily measurements, annual ports, and surveys export as separate CSVs. The HYCOM export is a CF-1.8 NetCDF classic file covering the selected grid centers, times and depths, including temperature, salinity, and both current components. **Share selection** restores these filters. **Download sources & query** saves a JSON manifest. Historical downloads use the bundled snapshots. A shared latest-station query reflects the readings available when it is reopened.
- **Surface.** Pan, zoom, switch between relief, daily OISST, HYCOM temperature, and salinity. Pick a point for a numerical readout. Select a reference date to map differences. The current trails use eastward and northward model velocity at the selected depth and accelerated display time.
- **3D basin.** Drag to orbit, Shift-drag to pan, and use the wheel or buttons to zoom. Change the vertical exaggeration and water opacity. **Cut basin** opens the near side along a straight transect and reveals the modeled water column. A curved glider transect appears as a ribbon. On devices without WebGL, a simpler depth-sorted mesh supports orbit and cutaway.
- **Section.** Choose **Draw transect**, then select A and B on the map. The section samples the gridded model, masks below the ETOPO seabed, and shows gray where model values are unavailable. Move the cursor over it to read distance, depth, location, and the modeled value. **Follow glider** builds a section along that day's profile locations. Outlined samples are within 25 km of the transect on the same UTC date.
- **Glider.** Select a diamond or use **Browse features**. Inspect temperature and salinity by measured depth, compare temperature with the noon HYCOM field, or play the profiles in timestamp order. Underwater sample points use their published profile positions.
- **Section CSV.** Download the active transect at 170 positions and valid model depth levels, together with same-day, passing glider samples within 25 km. Each row identifies its source coordinates, section position, spatial offset, date, depth, variable, and units.
- **Fisheries.** Enable **Fisheries survey · 2024**. Filter by survey season and 30-minute tows with biological fields. Selecting a station reveals its date, cruise, effort, and number of positive BIO codes. The map distinguishes missing biological entries from a recorded zero.
- **Event and observations.** Play individual replay days, run a 60-second guided sequence, or change the collection to **Latest coastal observations**. The event uses archived model and station data. The latest-station collection displays each provider's observation time and reading age.
- **Export.** The download control exports a PNG of the active map, 3D cut, or map with section, including the date, scale information and source attribution. **Field notes** contains the research comparison and links back into the visualizations.
- **Keyboard.** Focus the map to pan with arrow keys or rotate in 3D. Shift-arrow pans in 3D. Plus and minus zoom, Home resets the camera, and Enter samples the center. The section supports arrow-key inspection. **Browse features** gives keyboard access to the observation layers. Reduced-motion mode uses static current vectors.

## Data and research

| Source | What is included |
|---|---|
| [USGS Water Data API](https://api.waterdata.usgs.gov/) | Continuous discharge at the Nueces near Mathis, Mississippi at Baton Rouge, and Apalachicola near Sumatra. 8,583 readings span June 2023. The same gauges support recent updates. |
| [GCOOS / CBI Nueces Delta 2](https://erddap.gcoos.org/erddap/tabledap/CBI_042.html) | Historical salinity and temperature for the Nueces comparison and a separate recent temperature feed. |
| [USACE Principal Ports](https://services7.arcgis.com/n1YM8pTrFmm7L4hs/arcgis/rest/services/Principal_Ports/FeatureServer/0) | Total, domestic, foreign, import, and export tonnage for 28 selected U.S. Gulf port districts in calendar 2023. Imports and exports are components of foreign tonnage. |
| [NOAA ETOPO1](https://coastwatch.pfeg.noaa.gov/erddap/griddap/etopo180.html) | Regional elevation sampled every two arcminutes. The Gulf 3D mesh uses a lighter rendering grid. |
| [HYCOM GOMu0.04 experiment 90.1m000](https://www.hycom.org/data/gomu0pt04/expt-90pt1m000) | Eight noon UTC temperature, salinity and velocity volumes. The distributed subset samples every eighth horizontal grid point (0.32°) and every third depth level (14 levels). |
| [NOAA OISST v2.1](https://www.ncei.noaa.gov/products/optimum-interpolation-sst) | Daily 0.25° gridded surface temperature for all eight dates. |
| [TAMU Stommel / IOOS](https://gliders.ioos.us/erddap/tabledap/Stommel-20200813T1200.html) and [GCOOS GANDALF](https://gandalf.gcoos.org/) | 61 profiles with 10,037 sample rows. Temperature and salinity are filtered separately on passing aggregate QARTOD flags. |
| [NHC HURDAT2](https://www.nhc.noaa.gov/data/#hurdat) | Laura best-track positions, timestamps, storm status, and maximum sustained wind. |
| [NOAA CO-OPS](https://api.tidesandcurrents.noaa.gov/api/prod/) and [GCOOS CBI 042](https://erddap.gcoos.org/erddap/tabledap/CBI_042.html) | Galveston Pier 21, Grand Isle, Pensacola, Key West, and Nueces Delta 2. Water levels are referenced to local MLLW. CBI supplies recent temperature and has no 2020 record in this dataset. |
| [SEAMAP / FISH-PACE working extract](https://github.com/fish-pace/2026-proj-hypoxia-zones/tree/0992ad755376c79b3fae8d50e28c8bdafbbd44f6/data/inSitu_data) | 590 in-bounds survey records in June–November 2024. Original species-code identities and biomass units require a verified source dictionary. |

The [research findings](research/gulf-explorer-findings.md) give the observation–model matchups, track distances, fisheries effort counts, and a proposed teaching and research contribution to the [NAIRR Blue Economy project](https://nairr-blueeconomy.geos.tamu.edu/nairr-blueeconomy). The earlier [project brief](research/gulf-project-brief.md) records the initial idea exploration.

## Reproduce and maintain

The application sources are in `explorer/`. The compressed data bundle in `explorer/data/` is sufficient to reproduce the scientific results and rebuild the viewer without downloading the upstream datasets. The distributed HTML includes Three.js and Inter with their licenses.

```sh
python -m pip install -r tools/requirements-data.txt
python tools/analyze_event.py
python tools/package_viewer.py
```

To refresh the coastal archive, run `python tools/build_coastal.py`. It uses only the Python standard library. To acquire the replay and surveys again, run `python tools/build_atlas.py --cache /tmp/gulf-atlas-data`. Then rerun the analysis and packaging commands. The source authorities may revise their archives. The packaged bundles preserve the inputs used in the reported research.

Browser regression checks use Playwright, Chromium and SciPy. Run `python tests/smoke_viewer.py` to verify the map, the downloads, the restored selection, and the offline replay. With the local server running, add `--live-url http://127.0.0.1:4173` to verify the USGS, NOAA and GCOOS feeds. The optional `--export PATH.png` captures a cutaway through the product's export control.

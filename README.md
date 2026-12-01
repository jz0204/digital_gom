# Gulf Explorer

An interactive map and 3D ocean atlas for the Gulf of Mexico. The map opens full width with U.S. river gauges, a GCOOS estuary sensor, and port cargo. **Explore Nueces estuary** takes you from the river to the delta. **Get data here** retrieves the observations, surveys, port statistics, or modeled water column for a geographic area and date range. [Open the portable viewer](index.html)

The Nueces view uses a georeferenced USGS topographic map for local navigation. Instrument readings and annual cargo retain their own observation and reporting dates. [View the Nueces map](research/nueces-coastal-map.png) · [USGS The National Map](https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer)

## How the river, Gulf and economy connect

An estuary manager can ask how the salinity measured in the Nueces Delta varied as discharge changed upstream near Mathis. Both instruments have UTC timestamps. Their published locations are about 33 km apart in a straight line. In June 2023, the gauge supplied 2,823 instantaneous flow readings. The delta sensor supplied 585 passing salinity readings and 614 passing temperature readings. Flow and salinity overlap on 26 of the 30 days. Open the daily table and select June 30 to inspect a day with flow and a gap in salinity. Tides, diversions, wind, and water travel time can all affect this comparison.

The nearby Corpus Christi port district handled **189,775,751 tons** in calendar 2023. Its annual total describes economic activity in the same region. It appears once in the port export for any overlapping time window. The separate SEAMAP layer records the date, location, and effort of each 2024 tow. A study of habitat and catch would pair those tows with ocean conditions from the survey year and verified species metadata. These three scales support different questions about physical conditions, economic activity, and biological sampling.

| Data | How the atlas gets it | How the atlas links it |
|---|---|---|
| USGS instantaneous river discharge | Request the three monitoring locations and parameter 00060 from the Water Data OGC API. Retain timestamps, native units, approval status and qualifiers. | A river gauge is a point. The curated Nueces comparison uses the upstream gauge in the same river system. |
| GCOOS estuary salinity and temperature | Query selected variables and times through ERDDAP. Retain each variable only where its own aggregate QARTOD flag equals 1. | Compute an arithmetic mean per site, variable and UTC day. The paired table retains independent sample counts and blanks for missing means. |
| USACE port cargo | Query the published Principal Ports feature service by stable port code. Save tonnage components, reporting year, and district centroid. | Include a district if its centroid falls within the requested area and its reporting year overlaps the date filter. The annual statistic stays at district level. |
| SEAMAP fisheries survey | Read the versioned survey extract, keeping source station and cruise identifiers. | Select individual tows by coordinates and published survey date. |

The atlas keeps a compact copy of each source for offline use. It performs spatial filtering and time matching when someone requests a subset. Current sensor readings refresh independently through a cached relay. A port reporting-year update and a new model archive can follow their own release schedules. Provider requests and selection rules accompany the downloadable data. **Python requests for coastal sources** downloads a standard-library script that fetches the native USGS, GCOOS and USACE responses for the selected sites and times. The local map uses the published downstream mainstem and bay outlines to locate the instruments. [USGS NLDI](https://api.water.usgs.gov/nldi/) · [Census TIGERweb hydrography](https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Hydro/MapServer)

## Run the atlas

Download `index.html` and open it in a browser that permits local HTML, or run the following command from the repository for the full observation service.

```sh
python tools/serve.py
```

The server prints the local host and port (4173 by default). It uses the Python standard library. Its read-only relay refreshes eight fixed feeds from USGS, GCOOS and NOAA and caches responses for five minutes. Source timestamps and quality information appear in the station inspector. The latest view retains the last available reading during an upstream outage. A river gauge with no saved recent reading shows an explicit empty state.

The portable HTML contains the assets for the entire historical replay, the measurement snapshots, and the field notes. It can also be hosted on a static web server. In static mode the viewer attempts direct provider requests for updates. Browser cross-origin policy can limit those requests.

## Explore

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

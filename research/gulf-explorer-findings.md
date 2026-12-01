# What the Gulf Explorer replay reveals

The August 22–29, 2020 replay supports two research questions. How closely did the sampled HYCOM analysis match the temperature structure seen by Texas A&M’s *Stommel* glider? How close did the instruments actually get to Hurricane Laura? A separate 2024 fisheries layer shows where comparable survey effort is available for a future habitat study.

## The largest median temperature difference occurred at 150–300 m

Across 57 profiles with valid pairs in this depth range, the median within-profile HYCOM-minus-glider difference was **+0.52 °C**. The result changes with depth. In the upper 25 m the model was **0.20 °C cooler** by the same statistic. An inspection of surface colors alone misses that reversal. Select **Field notes → Inspect the glider section** in the viewer. The outlined points are measured samples. The colored background is the sampled model field. Select a profile and move **Inspect sampled depth** to read the pair. [Stommel observations](https://gliders.ioos.us/erddap/tabledap/Stommel-20200813T1200.html) · [HYCOM experiment](https://www.hycom.org/data/gomu0pt04/expt-90pt1m000)

![Median of within-profile temperature differences by depth](glider-model-comparison.png)

| Depth band | Profiles with pairs | Median signed difference | Median within-profile absolute error |
|---|---:|---:|---:|
| 0–25 m | 54 | −0.20 °C | 0.20 °C |
| 25–75 m | 57 | +0.23 °C | 0.34 °C |
| 75–150 m | 57 | +0.15 °C | 0.31 °C |
| 150–300 m | 57 | +0.52 °C | 0.52 °C |
| 300–500 m | 57 | +0.04 °C | 0.13 °C |
| 500–800 m | 61 | −0.14 °C | 0.29 °C |

**Method.** The replay contains 61 profiles and 10,037 sample rows with temperature or salinity passing the corresponding aggregate QARTOD test. Each temperature sample was paired with the same UTC day's noon HYCOM analysis at the nearest displayed grid cell. Temperature was linearly interpolated between bracketing model depths with valid values. The viewer distribution samples the native 1/25° product at 0.32° horizontal spacing and 14 depths. Median horizontal offset was 15.2 km, and the largest time offset was 12 hours. First take the median signed or absolute error within each profile and depth band, then take its median across profiles. The comparison uses the arrays delivered in the product. The glider remained on one mission, and successive dives can sample related water masses. Model assimilation and display-grid thinning also matter when interpreting agreement. [Reproduce the analysis](../tools/analyze_event.py)

## How close was the hurricane?

For 56 profiles whose times fell within the packaged NHC track, I interpolated storm-center latitude and longitude between bracketing fixes and calculated great-circle distance to the profile location. The closest was **211.1 km on August 26 at 18:31 UTC**. The shallowest accepted temperature in the replay was **10.8 m**, leaving **zero direct pairs** under an upper-10-m comparison with daily OISST. These checks constrain interpretation: the glider describes subsurface conditions along its own western Gulf track. This sample cannot establish cooling beneath the storm center or independently validate satellite surface temperature. [NHC best track](https://www.nhc.noaa.gov/data/#hurdat) · [NOAA OISST](https://www.ncei.noaa.gov/products/optimum-interpolation-sst)

## Which fisheries observations support a follow-up?

The FISH-PACE SEAMAP working table contains 591 station records in 2024. One reported longitude falls outside the configured Gulf bounds, leaving **590** locations. Of those, 575 record 30-minute tows, 547 contain at least one populated BIO field, and **541** meet both criteria. In the atlas, enable **Fisheries survey · 2024**, select a season, and toggle **30-minute tows with BIO data**. Inspecting a station reveals its cruise, original survey date, effort, and number of positive BIO codes. Missing biological fields remain missing. [Versioned fisheries working table](https://github.com/fish-pace/2026-proj-hypoxia-zones/blob/0992ad755376c79b3fae8d50e28c8bdafbbd44f6/data/inSitu_data/seamap_with_species.csv)

| Survey window | Stations in map bounds | 30-minute tows with BIO data | Median positive BIO codes per retained tow |
|---|---:|---:|---:|
| June–July 2024 | 348 | 311 | 33 |
| October–November 2024 | 242 | 230 | 30 |

This is a sampling-effort result. Differences in surveyed places, gear, and taxonomic recording limit ecological interpretation. The extract does not establish commercial landings or species abundance, and its dates preclude attribution to the 2020 hurricane.

## Contribution to the NAIRR Blue Economy project

**A reproducible observation–model comparison that students can interrogate in 3D.** The exercise is to find a visually plausible ocean feature, inspect a co-located observation, quantify the difference, and decide what time, depth, and spatial coverage allow them to conclude. The same packaged arrays support the animation, individual readouts, and summary statistics. The interactive survey filters make effort and cross-year mismatches visible. This complements the program’s geovisualization and fish-habitat modules. [NAIRR training catalog](https://nairr-blueeconomy.geos.tamu.edu/nairr-blueeconomy/modules)

A scientific extension would repeat the comparison on independent glider deployments using native-resolution model outputs and shorter time offsets, then test whether the 150–300 m warm discrepancy persists. A fisheries extension would obtain the original species-code dictionary and gear metadata, join **2024** ocean fields to the 541 comparable tows, and evaluate habitat associations on held-out cruises. Those are future tests. The current deliverables establish the method, document the eligible observations, and demonstrate a result for one deployment.

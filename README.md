# Thailand Hotspot Monitor · ระบบติดตามจุดความร้อน

**Live site · เปิดใช้งาน: https://sawarinz.github.io/thai-hotspot/**

A web map and dashboard for near-real-time NASA FIRMS hotspots over Thailand, built with MapLibre GL JS.
It is a static site: a GitHub Action fetches new data several times a day and deploys to GitHub Pages, so
there is no server to run and your FIRMS key never reaches the browser.

**Features**
- Hotspots from the **last 24 hours or 3 days**, with a filter per sensor: VIIRS NOAA-20, VIIRS NOAA-21, VIIRS S-NPP and MODIS Terra/Aqua
- **Area filter in four levels: region, province, district and subdistrict (tambon).** Pick from the lists, or click the map to go one level deeper.
- Filters for confidence and day/night. You can also show hotspots in neighbouring countries for context.
- Points coloured by age or by sensor, sized by fire radiative power (FRP). Click a point for details.
- **Layer switcher**
  - Basemaps: Light, Dark, Streets (OSM), Satellite (Esri), **Topographic (DLG)**, Sentinel-2 cloudless 2023, Daily VIIRS image (NASA GIBS, pick a date)
  - Overlays: **Land use 2025 (10 m)**, **Forest area 2025**, **Building footprints**, **province, district and subdistrict boundaries** (subdistricts appear once a province is chosen), hotspot heatmap, hotspots-per-province choropleth, place labels
- **Dashboard** (follows the filters): KPI tiles; hotspots over time stacked by sensor; counts by land use, by sensor, by region and by province, district or subdistrict; a table of the strongest hotspots
- **CSV download for the selected area only.** The download buttons work after you choose a region, province, district or subdistrict.
- **7-day history** (scroll down, or click "7-day history" at the top)
  - Step through the last 7 days **daily or in 12-hour periods** with the play button, the arrows or the time bars. Play repeats 10 times, then stops on the newest period (`PLAY_LOOPS` in `js/history.js`). The 12-hour periods (00–12 and 12–24 Thai time) separate the night and afternoon satellite passes.
  - Three map views: **Hotspots**, **Occurrence** (on how many days hotspots were found in each cell) and **Fire events**
  - Its own dashboard: 7-day totals, province, district or subdistrict by period, land use over time, new and continuing fire events, and the largest events. Downloads as CSV for the selected area.
  - It has its own filters for area, confidence and sensor.
- Thai / English switch. Works on phones (filters and dashboard open as slide-in panels).

```
GitHub Action (on a schedule)                    GitHub Pages (static)
  FIRMS API ──► scripts/fetch_firms.py ──► data/hotspots.json ──► index.html + js/ (MapLibre)
                 + subdistrict tagging              data/meta.json
                 + land-cover sampling (Esri/IO LULC)
```

---

## 1. Get a FIRMS MAP_KEY (free, takes 1 minute) · วิธีขอ API key

1. Open **https://firms.modaps.eosdis.nasa.gov/api/map_key/**
2. Enter your email address and click **Submit**.
3. FIRMS emails you a 32-character **MAP_KEY**.
4. Optional: check it works:
   `https://firms.modaps.eosdis.nasa.gov/mapserver/mapkey_status/?MAP_KEY=YOUR_KEY`

The key allows 5,000 requests per 10 minutes. This app uses 8 requests per update.

> ไทย: เข้า https://firms.modaps.eosdis.nasa.gov/api/map_key/ → กรอกอีเมล → กด Submit → ระบบจะส่ง MAP_KEY (32 ตัวอักษร) ทางอีเมล
> นำไปใส่เป็น GitHub Secret ชื่อ `FIRMS_MAP_KEY` (ดูขั้นตอนที่ 2) **ห้ามใส่ key ลงในโค้ดโดยตรง**

**Without a key** the script uses FIRMS' public South-East Asia files instead, so the app works right away. The API is
still recommended: it is the official per-sensor feed for the exact area, and it keeps working if the public files change.

No other key is needed. Every map layer uses free, keyless services.

## 2. Run your own copy on GitHub Pages

1. **Fork** this repository, then open the **Actions** tab of your fork and enable workflows.
2. **Settings → Secrets and variables → Actions → New repository secret**: name `FIRMS_MAP_KEY`, value = your key (recommended).
3. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. **Actions → "Update hotspots and deploy" → Run workflow** (the first run). After that it runs on a schedule.
5. The site is at `https://<YOUR-USER>.github.io/thai-hotspot/`.

Notes
- The schedule tries four times an hour, but GitHub delays or drops many scheduled runs, so updates can be hours apart.
  The update time is at the top of the page. For new data right away, use **Run workflow**.
- On public repositories GitHub disables schedules after 60 days without activity. `keep-active.yml` prevents this here by
  adding an empty commit when the last one is more than 30 days old. To use it in a fork, change the repository name in it.
- The page checks for new data every 5 minutes and reloads it automatically.

## 3. Run locally

**On a Mac, double-click `Start Hotspot App.command`.** It downloads the latest hotspots, starts the app and opens it in
your browser. The first start installs what it needs in this folder (Python 3 is required). Keep the Terminal window open while you use the app,
and close it to stop. **Update data** at the top of the page downloads new hotspots; this button works only on your own computer.

If macOS blocks the file because you downloaded the project as a ZIP, allow it in **System Settings → Privacy & Security → Open Anyway**.

> ไทย: ดับเบิลคลิก `Start Hotspot App.command` เพื่อเปิดแอป · กดปุ่ม **อัปเดตข้อมูล** บนหน้าเว็บเพื่อดาวน์โหลดข้อมูลใหม่ · ปิดหน้าต่าง Terminal เพื่อหยุดแอป

Or with commands, on any system:

```bash
pip install shapely              # once
python3 scripts/fetch_firms.py   # or: FIRMS_MAP_KEY=xxxx python3 scripts/fetch_firms.py
python3 scripts/dev_server.py    # then open http://127.0.0.1:8010
```

## Data sources

| Layer | Source | Notes |
|---|---|---|
| Hotspots | [NASA FIRMS](https://firms.modaps.eosdis.nasa.gov) (LANCE NRT) | VIIRS 375 m, MODIS 1 km. Times are shown in Thailand time (UTC+7). |
| Land use 2025 / Forest area | [Impact Observatory / Esri 10 m LULC](https://livingatlas.arcgis.com/landcover/) | The same source is used for the land-use statistics. "Forest" = the Trees class. |
| Building footprints | OpenStreetMap via [OpenFreeMap](https://openfreemap.org) | Shown at zoom 13 and above. |
| Admin boundaries | [OCHA COD-AB Thailand](https://data.humdata.org/dataset/cod-ab-tha) (from RTSD) | 77 provinces, 928 districts and 7,425 subdistricts, named in Thai and English. Prepared with `scripts/prepare_boundaries.sh`. |
| Satellite | Esri World Imagery, EOX Sentinel-2 cloudless 2023, NASA GIBS daily VIIRS | |
| Topographic (DLG) | [OpenTopoMap](https://opentopomap.org) | A stand-in until an official RTSD DLG service is available. |
| Light/Dark basemap | Esri Light/Dark Gray Canvas | |

### Swapping in official Thai services
Edit `js/config.js`. Each basemap and overlay has a `tiles` or `raster` URL. A WMS layer works as a raster source:
```js
raster: 'https://<server>/wms?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=<layer>&STYLES=&SRS=EPSG:3857' +
        '&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=true'
```
The server must allow CORS. To base the land-use **statistics** on another dataset, such as LDD land use or RFD forest
boundaries, change `sample_landcover()` in `scripts/fetch_firms.py`.

## Regions
Provinces are grouped into the six geographic regions: North (9 provinces), Northeast (20), Central (22), East (7), West (5) and
South (14). In this grouping Tak is in the West, and Phitsanulok, Sukhothai, Phetchabun, Phichit, Kamphaeng Phet, Nakhon Sawan and Uthai
Thani are in the Central region. To use another grouping, change `REGIONS` in `scripts/prepare_boundaries.sh` and run it again.

Borders are simplified to keep the site fast, so a hotspot within about 100 m of a border can be counted in the neighbouring subdistrict.

## How fire events are made
`link_events()` in `scripts/fetch_firms.py` joins hotspots in Thailand that are at most **1 km** and **36 hours** apart, step by step,
and keeps groups of **3 or more** detections. Change `EVENT_KM`, `EVENT_HOURS` and `EVENT_MIN` at the top of the script to tune this.

- An event is an estimate from satellite detections, not a confirmed fire report. Several satellites can detect the same fire.
- Events on built-up land seen on 3 or more days are tagged "Possible factory".
- Days in the history section are Thai calendar days, so totals can differ from the rolling 24-hour and 3-day windows of the live map.
- The data file keeps 7 days for Thailand and 3 days for neighbouring countries. Older data is not stored.

## Project layout
```
index.html            page layout
css/app.css           styles
js/app.js             map, filters, layers, popups
js/area.js            regions, provinces, districts, subdistricts: names, borders, selection
js/dashboard.js       KPI tiles, charts, tables, CSV
js/history.js         7-day history: time player, map, fire events, dashboard
js/config.js          layer URLs, colours, classes  ← edit here to change sources
js/i18n.js            Thai / English text
Start Hotspot App.command   double-click to start the app on a Mac
scripts/fetch_firms.py      data pipeline (run by the GitHub Action)
scripts/dev_server.py       local server, with the endpoint behind "Update data"
scripts/prepare_boundaries.sh   one-time boundary preparation
data/boundaries/      regions, provinces, districts, subdistricts (one file per province), country, names
.github/workflows/update-and-deploy.yml
.github/workflows/keep-active.yml
```

## Contributing and license
Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

The code is under the [MIT License](LICENSE). Data and map layers are not covered by it and keep their providers' own terms:
the boundaries in `data/boundaries/` come from OCHA COD-AB Thailand (CC BY-IGO), and hotspots, imagery and basemaps belong to the
sources listed above. Check those terms before heavy or commercial use.

> This site shows satellite detections for information only. It is not an official warning system; do not rely on it for emergency decisions.
> ข้อมูลนี้ใช้เพื่อเป็นข้อมูลประกอบเท่านั้น ไม่ใช่ระบบเตือนภัยอย่างเป็นทางการ

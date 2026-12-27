#!/usr/bin/env python3
"""Fetch NASA FIRMS active-fire hotspots for Thailand and neighbours.

Writes:
  data/hotspots.json   compact rows for the web app: Thailand 7 days, neighbours 72 h
  data/meta.json       update time, data source, per-sensor status

Each Thai hotspot is tagged with its province, district, subdistrict, land-cover class
(Esri / Impact Observatory 10 m Land Use Land Cover, sampled at the point) and
fire event (detections close together in space and time, see link_events).

Data source:
  * FIRMS_MAP_KEY set  -> FIRMS Area API (recommended, official, per-sensor)
  * no key             -> FIRMS public "active_fire" CSV files for South-East Asia

Usage:  python scripts/fetch_firms.py            (from the project root)
        FIRMS_MAP_KEY=xxxx python scripts/fetch_firms.py
"""
from __future__ import annotations

import csv
import io
import json
import math
import os
import sys
import time
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

from shapely.geometry import Point, shape
from shapely.prepared import prep
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
BOUNDS = DATA / "boundaries"
CACHE = DATA / "cache"

HOURS = 168                      # Thailand: 7 days, for the history section
NEIGHBOR_HOURS = 72              # neighbouring countries: only the live map shows them

# A fire event = detections linked by steps of at most EVENT_KM and EVENT_HOURS,
# with at least EVENT_MIN detections. Satellites pass about every 12 h, so 36 h
# lets an event survive one or two cloudy or missed passes.
EVENT_KM, EVENT_HOURS, EVENT_MIN = 1.0, 36, 3
BBOX = (92.0, 5.0, 110.0, 24.0)  # W, S, E, N  - Thailand plus neighbouring countries
UA = {"User-Agent": "thai-hotspot-dashboard/1.0"}

# code: (FIRMS API source id, public CSV path, label)
SENSORS = {
    "MODIS": ("MODIS_NRT", "modis-c6.1/csv/MODIS_C6_1_SouthEast_Asia_7d.csv", "MODIS (Terra/Aqua)"),
    "SNPP": ("VIIRS_SNPP_NRT", "suomi-npp-viirs-c2/csv/SUOMI_VIIRS_C2_SouthEast_Asia_7d.csv", "VIIRS S-NPP"),
    "N20": ("VIIRS_NOAA20_NRT", "noaa-20-viirs-c2/csv/J1_VIIRS_C2_SouthEast_Asia_7d.csv", "VIIRS NOAA-20"),
    "N21": ("VIIRS_NOAA21_NRT", "noaa-21-viirs-c2/csv/J2_VIIRS_C2_SouthEast_Asia_7d.csv", "VIIRS NOAA-21"),
}
FIRMS = "https://firms.modaps.eosdis.nasa.gov"

LULC_URL = ("https://ic.imagery1.arcgis.com/arcgis/rest/services/"
            "Sentinel2_10m_LandCover/ImageServer/getSamples")
LULC_YEAR = int(os.environ.get("LULC_YEAR", "2025"))


def http_get(url: str, data: bytes | None = None, timeout: int = 90) -> bytes:
    last = None
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, data=data, headers=UA)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001 - retry any network error
            last = e
            time.sleep(2 * (attempt + 1))
    # Only the host: a FIRMS API URL contains the key, and errors end up in the public meta.json
    raise RuntimeError(f"{urllib.parse.urlsplit(url).netloc} failed: {last}")


def fetch_sensor(code: str, key: str | None) -> list[dict]:
    src, public_path, _ = SENSORS[code]
    if key:
        bbox = ",".join(str(v) for v in BBOX)
        # The API limits days per request, so the 8 UTC dates that cover the last
        # 168 h are fetched as two 4-day requests.
        today = datetime.now(timezone.utc).date()
        urls = [f"{FIRMS}/api/area/csv/{key}/{src}/{bbox}/4/{today - timedelta(days=d)}" for d in (7, 3)]
    else:
        urls = [f"{FIRMS}/data/active_fire/{public_path}"]
    out = []
    for url in urls:
        text = http_get(url).decode("utf-8", "replace")
        if not text.lstrip().startswith("latitude"):
            if key:
                text = text.replace(key, "[key]")
            raise RuntimeError(text.strip()[:200] or "empty response")
        out.extend(csv.DictReader(io.StringIO(text)))
    return out


def norm_conf(raw: str) -> str:
    """Return l / n / h. VIIRS gives low|nominal|high, MODIS gives 0-100."""
    raw = (raw or "").strip().lower()
    if raw in ("l", "low"):
        return "l"
    if raw in ("h", "high"):
        return "h"
    if raw in ("n", "nominal"):
        return "n"
    try:
        v = float(raw)
    except ValueError:
        return "n"
    return "l" if v < 30 else ("h" if v >= 80 else "n")


def load_admin():
    country = shape(json.loads((BOUNDS / "country.geojson").read_text())["features"][0]["geometry"])
    subs = [f for path in sorted((BOUNDS / "subdistricts").glob("*.geojson"))
            for f in json.loads(path.read_text(encoding="utf-8"))["features"]]
    geoms = [shape(f["geometry"]) for f in subs]
    return prep(country.buffer(0.01)), STRtree(geoms), geoms, [f["properties"]["pcode"] for f in subs]


def locate(tree: STRtree, geoms: list, pt: Point) -> int:
    idx = tree.query(pt)
    for i in idx:
        if geoms[int(i)].covers(pt):
            return int(i)
    # point fell in a simplification gap / on the coast: take the nearest polygon
    near = tree.query_nearest(pt, max_distance=0.05)
    return int(near[0]) if len(near) else -1


def sample_landcover(points: list[tuple[float, float]], cache: dict) -> dict:
    """Fill cache["lat,lon"] = class code for points missing from the cache."""
    todo = [p for p in dict.fromkeys(points) if f"{p[0]:.4f},{p[1]:.4f}" not in cache]
    if not todo:
        return cache
    start = int(datetime(LULC_YEAR, 1, 1, tzinfo=timezone.utc).timestamp() * 1000)
    end = int(datetime(LULC_YEAR, 12, 31, 23, 59, tzinfo=timezone.utc).timestamp() * 1000)
    step = 400

    def sample(chunk):
        geom = {"points": [[lon, lat] for lat, lon in chunk], "spatialReference": {"wkid": 4326}}
        body = urllib.parse.urlencode({
            "geometry": json.dumps(geom), "geometryType": "esriGeometryMultipoint",
            "returnFirstValueOnly": "true", "time": f"{start},{end}", "f": "json",
        }).encode()
        found = {}
        try:
            res = json.loads(http_get(LULC_URL, data=body, timeout=120))
            for s in res.get("samples", []):
                lat, lon = chunk[int(s["locationId"])]
                try:
                    found[f"{lat:.4f},{lon:.4f}"] = int(float(s.get("value")))
                except (TypeError, ValueError):
                    pass
        except Exception as e:  # noqa: BLE001 - land cover is optional
            print(f"  land cover sampling failed for a batch: {e}", file=sys.stderr)
        return found

    with ThreadPoolExecutor(4) as pool:
        for found in pool.map(sample, [todo[i:i + step] for i in range(0, len(todo), step)]):
            cache.update(found)
    return cache


def link_events(rows: list[dict]) -> int:
    """Set r["e"] = fire-event id (1..n, oldest first) or 0; return the number of events."""
    parent = list(range(len(rows)))

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    # grid cells at least EVENT_KM wide, so only the 8 neighbours need checking
    d_lat = EVENT_KM / 111.0
    d_lon = d_lat / math.cos(math.radians(BBOX[3]))
    grid = defaultdict(list)
    for i, r in enumerate(rows):
        grid[int(r["lat"] // d_lat), int(r["lon"] // d_lon)].append(i)
    for (gy, gx), members in grid.items():
        near = [j for dy in (-1, 0, 1) for dx in (-1, 0, 1) for j in grid.get((gy + dy, gx + dx), ())]
        for i in members:
            a = rows[i]
            km_lon = 111.32 * math.cos(math.radians(a["lat"]))
            for j in near:
                b = rows[j]
                if j <= i or abs(a["t"] - b["t"]) > EVENT_HOURS * 3600:
                    continue
                if math.hypot((a["lat"] - b["lat"]) * 111.0, (a["lon"] - b["lon"]) * km_lon) <= EVENT_KM:
                    parent[find(i)] = find(j)
    size = Counter(find(i) for i in range(len(rows)))
    ids: dict[int, int] = {}
    for i in sorted(range(len(rows)), key=lambda k: rows[k]["t"]):
        root = find(i)
        rows[i]["e"] = ids.setdefault(root, len(ids) + 1) if size[root] >= EVENT_MIN else 0
    return len(ids)


def main() -> int:
    key = os.environ.get("FIRMS_MAP_KEY", "").strip() or None
    if key and not key.isalnum():
        print("FIRMS_MAP_KEY should contain only letters and digits; check the saved value", file=sys.stderr)
        return 1
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(hours=HOURS)
    print(f"Source: {'FIRMS Area API' if key else 'FIRMS public CSV (no key)'}")

    in_th, tree, geoms, codes = load_admin()
    status, rows = {}, []
    w, s, e, n = BBOX
    with ThreadPoolExecutor(len(SENSORS)) as pool:
        downloads = {code: pool.submit(fetch_sensor, code, key) for code in SENSORS}
    for code in SENSORS:
        try:
            recs = downloads[code].result()
            kept, latest = 0, None
            for r in recs:
                lat, lon = float(r["latitude"]), float(r["longitude"])
                if not (s <= lat <= n and w <= lon <= e):
                    continue
                t = r["acq_time"].zfill(4)
                dt = datetime.strptime(f"{r['acq_date']} {t}", "%Y-%m-%d %H%M").replace(tzinfo=timezone.utc)
                if dt < cutoff:
                    continue
                latest = max(latest, dt) if latest else dt
                sat = r.get("satellite", "")
                sub = {"T": "Terra", "A": "Aqua", "Terra": "Terra", "Aqua": "Aqua"}.get(sat, "") if code == "MODIS" else ""
                rows.append({
                    "lat": round(lat, 5), "lon": round(lon, 5), "t": int(dt.timestamp()),
                    "s": code, "sub": sub, "c": norm_conf(r.get("confidence", "")),
                    "frp": round(float(r.get("frp") or 0), 2), "dn": r.get("daynight", ""),
                    "b": round(float(r.get("bright_ti4") or r.get("brightness") or 0), 1),
                })
                kept += 1
            status[code] = {"ok": True, "count": kept,
                            "latest": latest.isoformat().replace("+00:00", "Z") if latest else None}
            print(f"  {code:5s} {kept:6d} hotspots")
        except Exception as ex:  # noqa: BLE001 - keep other sensors going
            # never write the key: meta.json is public
            msg = str(ex).replace(key, "[key]") if key else str(ex)
            status[code] = {"ok": False, "count": 0, "error": msg[:300]}
            print(f"  {code:5s} FAILED: {msg}", file=sys.stderr)

    if not any(v["ok"] for v in status.values()):
        print("No sensor could be downloaded; the existing data files were kept", file=sys.stderr)
        return 1

    # admin + country tagging
    th_pts = []
    for r in rows:
        pt = Point(r["lon"], r["lat"])
        if in_th.contains(pt):
            i = locate(tree, geoms, pt)
            # THA.039.001.002 = province 039, district 001, subdistrict 002
            r["sd"] = codes[i] if i >= 0 else ""
        else:
            r["sd"] = ""
        r["p"], r["d"], r["th"] = r["sd"][:7], r["sd"][:11], 1 if r["sd"] else 0
        r["e"] = 0
        if r["th"]:
            th_pts.append((r["lat"], r["lon"]))
    recent = int((now - timedelta(hours=NEIGHBOR_HOURS)).timestamp())
    rows = [r for r in rows if r["th"] or r["t"] >= recent]
    n_events = link_events([r for r in rows if r["th"]])

    # land cover (cached between runs; only new points are sampled)
    CACHE.mkdir(parents=True, exist_ok=True)
    cache_file = CACHE / "landcover.json"
    cache = json.loads(cache_file.read_text()) if cache_file.exists() else {}
    before = len(cache)
    cache = sample_landcover(th_pts, cache)
    print(f"  land cover: {len(cache) - before} new samples, {len(th_pts)} Thai points")
    live = {f"{la:.4f},{lo:.4f}" for la, lo in th_pts}
    cache = {k: v for k, v in cache.items() if k in live}
    cache_file.write_text(json.dumps(cache, separators=(",", ":")))
    for r in rows:
        r["lc"] = cache.get(f"{r['lat']:.4f},{r['lon']:.4f}", 0) if r["th"] else 0

    rows.sort(key=lambda r: r["t"])
    fields = ["lat", "lon", "t", "s", "sub", "c", "frp", "dn", "b", "th", "p", "d", "sd", "lc", "e"]
    out = {"fields": fields, "rows": [[r[f] for f in fields] for r in rows]}
    DATA.mkdir(exist_ok=True)
    (DATA / "hotspots.json").write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))

    meta = {
        "updated": now.isoformat(timespec="seconds").replace("+00:00", "Z"),
        "source": "api" if key else "public",
        "hours": HOURS, "events": n_events,
        "event_rule": {"km": EVENT_KM, "hours": EVENT_HOURS, "min": EVENT_MIN}, "bbox": BBOX, "lulc_year": LULC_YEAR,
        "total": len(rows), "thailand": sum(r["th"] for r in rows),
        "sensors": {c: {**status.get(c, {}), "label": SENSORS[c][2]} for c in SENSORS},
    }
    (DATA / "meta.json").write_text(json.dumps(meta, indent=1))
    print(f"Wrote {len(rows)} hotspots ({meta['thailand']} in Thailand, {n_events} fire events)")
    return 0


if __name__ == "__main__":
    sys.exit(main())

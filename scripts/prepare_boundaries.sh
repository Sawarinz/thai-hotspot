#!/usr/bin/env bash
# One-time preparation of Thailand administrative boundaries (already done; output is in data/boundaries).
# Source: OCHA COD-AB Thailand (HDX, CC BY-IGO) https://data.humdata.org/dataset/cod-ab-tha
# Needs GDAL (ogr2ogr) and python3 with shapely 2.2 or newer. Takes about 3 minutes.
set -euo pipefail
cd "$(dirname "$0")/.."
TMP=$(mktemp -d)
curl -sL -o "$TMP/tha.gdb.zip" \
  "https://data.humdata.org/dataset/d24bdc45-eb4c-4e3d-8b16-44db02667c27/resource/ccbf3740-0638-48ea-b612-cdb61ef5462c/download/tha_admin_boundaries.gdb.zip"
unzip -q "$TMP/tha.gdb.zip" -d "$TMP"
G="$TMP/tha_admin_boundaries.gdb"
O=data/boundaries
mkdir -p "$O"
opts=(-lco COORDINATE_PRECISION=4 -lco RFC7946=YES -overwrite)
ogr2ogr -f GeoJSON "$O/provinces.geojson" "$G" "${opts[@]}" -simplify 0.003 \
  -sql "SELECT adm1_pcode AS pcode, adm1_name AS name_en, adm1_name1 AS name_th FROM tha_admin1"
ogr2ogr -f GeoJSON "$O/districts.geojson" "$G" "${opts[@]}" -simplify 0.0015 \
  -sql "SELECT adm2_pcode AS pcode, adm2_name AS name_en, adm2_name1 AS name_th, adm1_pcode AS p_pcode FROM tha_admin2"
ogr2ogr -f GeoJSON "$O/country.geojson" "$G" "${opts[@]}" -simplify 0.003 \
  -sql "SELECT adm0_pcode AS pcode FROM tha_admin0"
ogr2ogr -f GeoJSON "$TMP/subdistricts.geojson" "$G" -lco COORDINATE_PRECISION=5 \
  -sql "SELECT adm3_pcode AS pcode, adm3_name AS name_en, adm3_name1 AS name_th FROM tha_admin3"
python3 - "$TMP/subdistricts.geojson" <<'EOF'
import json
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import MultiPolygon, Polygon, mapping, shape

# Six geographic regions of Thailand (Royal Society of Thailand / National Geographical Committee).
# To use another grouping, move the provinces here and run this script again.
REGIONS = {
    "R.N": ("North", "ภาคเหนือ", "Chiang Rai, Chiang Mai, Nan, Phayao, Phrae, Mae Hong Son, Lampang, Lamphun, Uttaradit"),
    "R.NE": ("Northeast", "ภาคตะวันออกเฉียงเหนือ", "Kalasin, Khon Kaen, Chaiyaphum, Nakhon Phanom, Nakhon Ratchasima, Bueng Kan, Buri Ram, "
             "Maha Sarakham, Mukdahan, Yasothon, Roi Et, Loei, Si Sa Ket, Sakon Nakhon, Surin, Nong Khai, Nong Bua Lam Phu, "
             "Amnat Charoen, Udon Thani, Ubon Ratchathani"),
    "R.C": ("Central", "ภาคกลาง", "Bangkok, Kamphaeng Phet, Chai Nat, Nakhon Nayok, Nakhon Pathom, Nakhon Sawan, Nonthaburi, Pathum Thani, "
            "Phra Nakhon Si Ayutthaya, Phichit, Phitsanulok, Phetchabun, Lop Buri, Samut Prakan, Samut Songkhram, Samut Sakhon, "
            "Saraburi, Sing Buri, Sukhothai, Suphan Buri, Ang Thong, Uthai Thani"),
    "R.E": ("East", "ภาคตะวันออก", "Chanthaburi, Chachoengsao, Chon Buri, Trat, Prachin Buri, Rayong, Sa Kaeo"),
    "R.W": ("West", "ภาคตะวันตก", "Kanchanaburi, Tak, Prachuap Khiri Khan, Phetchaburi, Ratchaburi"),
    "R.S": ("South", "ภาคใต้", "Krabi, Chumphon, Trang, Nakhon Si Thammarat, Narathiwat, Pattani, Phangnga, Phatthalung, Phuket, "
            "Yala, Ranong, Songkhla, Satun, Surat Thani"),
}
BOUNDS = Path("data/boundaries")


def dump(path, features):
    path.write_text(json.dumps({"type": "FeatureCollection", "features": features}, ensure_ascii=False, separators=(",", ":")),
                    encoding="utf-8")


def rounded(geom, digits=4):
    """Round the coordinates and keep only polygon parts."""
    geom = shapely.set_precision(shapely.make_valid(geom), 10 ** -digits)
    parts = [g for g in shapely.get_parts(shapely.get_parts(geom)) if isinstance(g, Polygon) and g.area > 0]
    out = mapping(parts[0] if len(parts) == 1 else MultiPolygon(parts))

    def walk(c):
        return [round(v, digits) for v in c] if isinstance(c[0], float) else [walk(x) for x in c]
    return {"type": out["type"], "coordinates": walk(out["coordinates"])}


# simplification can turn a polygon into a GeometryCollection: keep only the polygon parts
for name in ("provinces", "districts"):
    path = f"data/boundaries/{name}.geojson"
    d = json.load(open(path))
    for f in d["features"]:
        if f["geometry"]["type"] == "GeometryCollection":
            parts = []
            for g in shape(f["geometry"]).geoms:
                if isinstance(g, Polygon):
                    parts.append(g)
                elif isinstance(g, MultiPolygon):
                    parts.extend(g.geoms)
            f["geometry"] = mapping(MultiPolygon(parts))
    json.dump(d, open(path, "w"), ensure_ascii=False, separators=(",", ":"))

# subdistricts: simplified together, so neighbours keep the same border; one file per province
subs = json.load(open(sys.argv[1]))["features"]
geoms = np.array([shape(f["geometry"]) for f in subs])
geoms = shapely.coverage_clean(geoms, gap_width=0.0002, snapping_distance=0.00002)  # borders that do not quite meet
geoms = shapely.coverage_simplify(geoms, 0.001)
(BOUNDS / "subdistricts").mkdir(exist_ok=True)
by_province = defaultdict(list)
for f, g in zip(subs, geoms):
    f["geometry"] = rounded(g)
    by_province[f["properties"]["pcode"][:7]].append(f)
for code, features in by_province.items():
    dump(BOUNDS / "subdistricts" / f"{code}.geojson", features)

# regions: joined from the same subdistricts
code_of = {f["properties"]["name_en"]: f["properties"]["pcode"]
           for f in json.load(open(BOUNDS / "provinces.geojson"))["features"]}
prov_of = np.array([f["properties"]["pcode"][:7] for f in subs])
regions = []
for code, (en, th, names) in REGIONS.items():
    members = sorted(code_of.pop(n.strip()) for n in names.split(","))
    geom = shapely.union_all(geoms[np.isin(prov_of, members)], grid_size=0.0001).buffer(0.001).buffer(-0.001)
    regions.append({"type": "Feature", "properties": {"pcode": code, "name_en": en, "name_th": th, "provinces": members},
                    "geometry": rounded(geom.simplify(0.003), 3)})
assert not code_of, f"provinces without a region: {list(code_of)}"
dump(BOUNDS / "regions.geojson", regions)

out = {f["properties"]["pcode"]: [f["properties"]["name_en"], f["properties"]["name_th"]] for f in [*regions, *subs]}
for f in ("provinces", "districts"):
    for ft in json.load(open(f"data/boundaries/{f}.geojson"))["features"]:
        p = ft["properties"]
        out[p["pcode"]] = [p["name_en"], p["name_th"]]
json.dump(out, open("data/boundaries/admin_names.json", "w"), ensure_ascii=False, separators=(",", ":"))
EOF
rm -rf "$TMP"
echo "done"

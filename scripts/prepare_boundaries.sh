#!/usr/bin/env bash
# One-time preparation of Thailand administrative boundaries (already done; output is in data/boundaries).
# Source: OCHA COD-AB Thailand (HDX, CC BY-IGO) https://data.humdata.org/dataset/cod-ab-tha
# Needs GDAL (ogr2ogr) and python3.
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
python3 - <<'EOF'
import json
from shapely.geometry import MultiPolygon, Polygon, mapping, shape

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

out = {}
for f in ("provinces", "districts"):
    for ft in json.load(open(f"data/boundaries/{f}.geojson"))["features"]:
        p = ft["properties"]
        out[p["pcode"]] = [p["name_en"], p["name_th"]]
json.dump(out, open("data/boundaries/admin_names.json", "w"), ensure_ascii=False, separators=(",", ":"))
EOF
rm -rf "$TMP"
echo "done"

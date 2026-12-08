#!/usr/bin/env python3
"""Extract drivable OSM road centerlines from a .osm.pbf for build-street-index.mjs.

Fallback when public Overpass servers are unavailable:
  curl -o /tmp/NewYork.osm.pbf https://download.bbbike.org/osm/bbbike/NewYork/NewYork.osm.pbf
  pip install osmium
  python3 scripts/osm-roads-from-pbf.py /tmp/NewYork.osm.pbf /tmp/nyc-roads.json
  node scripts/build-street-index.mjs --roads /tmp/nyc-roads.json
"""
import json
import sys

import osmium

HIGHWAYS = {
    "motorway", "motorway_link", "trunk", "trunk_link", "primary", "primary_link",
    "secondary", "secondary_link", "tertiary", "tertiary_link", "unclassified",
    "residential", "living_street", "service", "busway", "road",
}


def main(src, out):
    ways = []
    for obj in osmium.FileProcessor(src).with_locations().with_filter(osmium.filter.KeyFilter("highway")):
        if not obj.is_way() or obj.tags.get("highway") not in HIGHWAYS:
            continue
        pts = []
        for n in obj.nodes:
            if n.location.valid():
                pts.append([round(n.location.lat, 6), round(n.location.lon, 6)])
        if len(pts) >= 2:
            ways.append({"highway": obj.tags.get("highway"), "pts": pts})
    with open(out, "w") as f:
        json.dump(ways, f)
    print(f"Wrote {out} ways={len(ways)}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])

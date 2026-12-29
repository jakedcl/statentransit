#!/usr/bin/env node
/**
 * Build src/data/places.json: named places in Manhattan and on Staten Island (shops, offices,
 * hospitals, schools, museums…) for the trip planner's search. Data © OpenStreetMap
 * contributors, ODbL. The app searches this file itself, so no outside place search can go
 * down or rate-limit it. Re-run every few months:
 *   npm run places:build
 *   npm run places:build -- manhattan.json staten-island.json   (saved Overpass answers)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { haversineMeters } from "./shape-geometry.mjs";
import { plainPlaceText } from "../config/place-text.ts";

const OUT = join(import.meta.dirname, "../src/data/places.json");
const OVERPASS = "https://overpass-api.de/api/interpreter";
const KEYS = ["amenity", "shop", "tourism", "office", "healthcare", "leisure", "building", "historic"];
const BOROUGHS = [["M", "Manhattan"], ["S", "Staten Island"]];
const SAME_PLACE_METERS = 200;

/** Things nobody plans a bus trip to, or that only name a pole on the sidewalk. */
const SKIP = new Set([
  "artwork", "atm", "bench", "bicycle_parking", "bicycle_rental", "charging_station", "clock",
  "drinking_water", "fountain", "information", "loading_dock", "memorial", "parking",
  "parking_entrance", "parking_space", "pitch", "post_box", "shelter", "taxi", "telephone",
  "toilets", "vending_machine", "waste_basket", "plaque", "dog_park",
]);
const HOMES = new Set(["apartments", "residential", "house", "dormitory", "yes"]);
/** Listed ahead of a deli that happens to share the word. */
const MAJOR = new Set([
  "hospital", "university", "college", "mall", "department_store", "museum", "theatre",
  "stadium", "courthouse", "library", "townhall", "zoo", "aquarium", "attraction",
]);

function query(borough) {
  return `[out:json][timeout:170];
area["boundary"="administrative"]["name"="${borough}"]["admin_level"="7"]->.a;
(${KEYS.map((k) => `nwr(area.a)["name"]["${k}"];`).join("")});
out center tags;`;
}

async function elementsFor(borough, file) {
  if (file) return JSON.parse(readFileSync(file, "utf8")).elements;
  const res = await fetch(OVERPASS, {
    method: "POST",
    headers: { "User-Agent": "SimBus/1.0 (https://simbus.app)" },
    body: new URLSearchParams({ data: query(borough) }),
  });
  if (!res.ok) throw new Error(`Overpass ${res.status} for ${borough}`);
  return (await res.json()).elements;
}

const clean = (text) => (text ?? "").replace(/[\t\n,]+/g, " ").replace(/\s+/g, " ").trim();

function toPlace(el, borough) {
  const tags = el.tags ?? {};
  const kinds = KEYS.map((k) => tags[k]).filter(Boolean);
  if (kinds.some((k) => SKIP.has(k)) && !tags.wikidata) return null;
  const onlyBuilding = !KEYS.some((k) => k !== "building" && tags[k]);
  if (onlyBuilding && HOMES.has(tags.building) && !tags.wikidata) return null;
  const lat = el.lat ?? el.center?.lat;
  const lon = el.lon ?? el.center?.lon;
  const name = clean(tags.name);
  const search = plainPlaceText(name);
  if (search.length < 2 || lat === undefined || lon === undefined) return null;
  return {
    name,
    search,
    address: clean([tags["addr:housenumber"], tags["addr:street"]].filter(Boolean).join(" ")),
    borough,
    lat,
    lon,
    major: kinds.some((k) => MAJOR.has(k)) || (tags.wikidata && !tags.brand) ? 1 : 0,
  };
}

const files = process.argv.slice(2);
const byName = new Map();
for (const [i, [code, borough]] of BOROUGHS.entries()) {
  const elements = await elementsFor(borough, files[i]);
  if (elements.length < 1000) throw new Error(`Only ${elements.length} places for ${borough}`);
  for (const el of elements) {
    const place = toPlace(el, code);
    if (!place) continue;
    const list = byName.get(place.search) ?? [];
    // A place is often mapped twice: its building and its front door. Keep one, with the address.
    const twin = list.find(
      (p) => haversineMeters([p.lat, p.lon], [place.lat, place.lon]) < SAME_PLACE_METERS &&
        (!p.address || !place.address || p.address === place.address),
    );
    if (twin) {
      twin.address ||= place.address;
      twin.major ||= place.major;
      continue;
    }
    list.push(place);
    byName.set(place.search, list);
  }
}
const places = [...byName.values()].flat().sort((a, b) => (a.search < b.search ? -1 : a.search > b.search ? 1 : a.lat - b.lat));
// One line per place, so a search scans text instead of parsing thousands of objects.
const rows = places
  .map((p) => [p.search, p.name, p.address, p.borough, p.lat.toFixed(4), p.lon.toFixed(4), p.major].join("\t"))
  .join("\n");
writeFileSync(OUT, `${JSON.stringify({ builtAt: new Date().toISOString().slice(0, 10), source: "OpenStreetMap contributors, ODbL", rows })}\n`);
console.log(`Wrote ${places.length} places`);

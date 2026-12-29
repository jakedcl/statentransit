import placesData from "../data/places.json";
import { haversineMeters } from "../../config/geo";
import { plainPlaceText } from "../../config/place-text";
import {
  STATEN_ISLAND_GEOCODE_FOCUS,
  type GeocodeFocus,
} from "../../config/planner-suggestions.ts";
import type { GeocodeFeature } from "./geosearch";

const MIN_QUERY = 3;
/** More than the list shows: the planner re-sorts by which side of the water you start on. */
const MAX_RESULTS = 12;
const BOROUGH: Record<string, string> = { M: "Manhattan", S: "Staten Island" };
/** "\n" on both ends, so every line can be found the same way. */
const ROWS = `\n${placesData.rows}\n`;

/** Lines (without the newlines) whose name has a word starting with `token`. */
function linesWithWord(token: string): string[] {
  const lines: string[] = [];
  let at = 0;
  while ((at = ROWS.indexOf(token, at)) !== -1) {
    const start = ROWS.lastIndexOf("\n", at) + 1;
    const end = ROWS.indexOf("\n", at);
    const before = ROWS[at - 1];
    if ((before === "\n" || before === " ") && at < ROWS.indexOf("\t", start)) {
      lines.push(ROWS.slice(start, end));
      at = end;
    } else {
      at += token.length;
    }
  }
  return lines;
}

const startsWord = (text: string, token: string) => ` ${text}`.includes(` ${token}`);

/**
 * Named places in Manhattan and on Staten Island matching every word typed, in the name or the
 * street ("macys 34"). Best name match first, then well-known places, then nearest `focus`.
 */
export function searchPlaces(
  query: string,
  focus: GeocodeFocus = STATEN_ISLAND_GEOCODE_FOCUS,
): GeocodeFeature[] {
  const q = plainPlaceText(query);
  if (q.length < MIN_QUERY) return [];
  const tokens = q.split(" ");
  const longest = tokens.reduce((a, b) => (b.length > a.length ? b : a));
  const hits: Array<{ feature: GeocodeFeature; rank: number; major: number; meters: number }> = [];
  for (const line of linesWithWord(longest)) {
    const [search = "", name = "", address = "", borough = "", lat, lon, major] = line.split("\t");
    const street = plainPlaceText(address);
    if (!tokens.every((t) => startsWord(search, t) || startsWord(street, t))) continue;
    const point = { lat: Number(lat), lon: Number(lon) };
    hits.push({
      feature: {
        label: `${name}, ${BOROUGH[borough] ?? "New York"}`,
        ...(address ? { address } : {}),
        ...point,
        layer: "venue",
        source: "places",
      },
      rank: search === q ? 0 : search.startsWith(q) ? 1 : 2,
      major: Number(major),
      meters: haversineMeters(focus.lat, focus.lon, point.lat, point.lon),
    });
  }
  return hits
    .sort((a, b) => a.rank - b.rank || b.major - a.major || a.meters - b.meters)
    .slice(0, MAX_RESULTS)
    .map((hit) => hit.feature);
}

/** "trader joes union square" finds nothing as typed; show the Trader Joe's stores instead. */
export function searchPlacesLoosely(query: string, focus?: GeocodeFocus): GeocodeFeature[] {
  const tokens = plainPlaceText(query).split(" ");
  // Starting with a number means an address, and half an address is a wrong answer.
  if (/^\d/.test(tokens[0] ?? "")) return [];
  while (tokens.length > 2) {
    tokens.pop();
    const found = searchPlaces(tokens.join(" "), focus);
    if (found.length) return found;
  }
  return [];
}

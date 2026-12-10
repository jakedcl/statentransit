import {
  busMarkerLabelCssClass,
  busMarkerLabelTierForBody,
  busMarkerLabelTierForText,
} from "./bus-marker.ts";
import { NETWORK_MAP_ROUTE_PREFIX } from "./network-map.ts";

/**
 * Compact map marker text from a GTFS short name or SIRI LineRef
 * (agency portion stripped via config prefix, not ad hoc SIM logic in UI).
 */
export function routeMarkerLabel(routeIdOrShort: string): string {
  let short = routeIdOrShort.trim();
  if (!short) return "";

  if (short.includes("_")) {
    short = short.slice(short.lastIndexOf("_") + 1);
  }
  if (short.includes(" ")) {
    const space = short.lastIndexOf(" ");
    if (space >= 0) short = short.slice(space + 1);
  }

  if (
    NETWORK_MAP_ROUTE_PREFIX &&
    short.startsWith(NETWORK_MAP_ROUTE_PREFIX)
  ) {
    return short.slice(NETWORK_MAP_ROUTE_PREFIX.length);
  }
  return short;
}

export type RouteMarkerLabelParts = { body: string; suffix: string | null };

/** Trailing express C/X (1C, 33C, 4X) for suffix typography; same disc as plain routes. */
export function routeMarkerLabelParts(label: string): RouteMarkerLabelParts {
  if (label.length < 2) return { body: label, suffix: null };
  const last = label.at(-1)!;
  if (last !== "C" && last !== "X") return { body: label, suffix: null };
  const body = label.slice(0, -1);
  if (!/^[0-9]{1,2}$/.test(body)) return { body: label, suffix: null };
  return { body, suffix: last };
}

/** Typography class for map markers and route pills (tiers from config/bus-marker.ts). */
export function routeMarkerLabelSizeClass(label: string): string {
  const parts = routeMarkerLabelParts(label);
  const tier = parts.suffix
    ? busMarkerLabelTierForBody(parts.body)
    : busMarkerLabelTierForText(label);
  return busMarkerLabelCssClass(tier);
}
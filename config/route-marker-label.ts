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

export function routeMarkerLabelSizeClass(label: string): string {
  if (label.length >= 4) return "bus-marker-code--mini";
  if (label.length >= 3) return "bus-marker-code--tight";
  return "";
}
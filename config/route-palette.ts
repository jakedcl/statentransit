import { sortSimRouteShortNames } from "./scope.ts";

/** High-contrast family colors on the light map basemap (one per legend corridor). */
export const ROUTE_FAMILY_COLORS: Record<string, string> = {
  "SIM 1": "#B42318",
  "SIM 2": "#C4320A",
  "SIM 3 express": "#1E3A8A",
  "SIM 4": "#15803D",
  "SIM 5–11": "#6D28D9",
  "SIM 15": "#0F766E",
  "SIM 22–26": "#9D174D",
  "SIM 30 / 32": "#92400E",
  Other: "#374151",
};

const FALLBACK_SATURATION = 76;
const FALLBACK_LIGHTNESS = 36;

function hashRoute(shortName: string): number {
  let h = 0;
  for (let i = 0; i < shortName.length; i++) {
    h = (h * 31 + shortName.charCodeAt(i)) >>> 0;
  }
  return h;
}

/** Corridor labels for grouping (legend sort order and color families). */
export function routeLegendGroup(shortName: string): string {
  if (shortName === "SIM1" || shortName === "SIM1C") return "SIM 1";
  if (shortName === "SIM2") return "SIM 2";
  if (
    shortName === "SIM3" ||
    shortName === "SIM3C" ||
    shortName === "SIM31" ||
    shortName === "SIM33" ||
    shortName === "SIM33C" ||
    shortName === "SIM34" ||
    shortName === "SIM35"
  ) {
    return "SIM 3 express";
  }
  if (shortName === "SIM4" || shortName === "SIM4C" || shortName === "SIM4X") {
    return "SIM 4";
  }
  if (
    /^SIM[5-9]$/.test(shortName) ||
    shortName === "SIM8X" ||
    shortName === "SIM11"
  ) {
    return "SIM 5–11";
  }
  if (shortName === "SIM15") return "SIM 15";
  if (/^SIM2[2-6]$/.test(shortName)) return "SIM 22–26";
  if (shortName === "SIM30" || shortName === "SIM32") return "SIM 30 / 32";
  const m = shortName.match(/^SIM(\d+)/);
  if (m) return `SIM ${m[1]}`;
  return "Other";
}

export function routeFamilyColor(shortName: string): string {
  const family = routeLegendGroup(shortName);
  const known = ROUTE_FAMILY_COLORS[family];
  if (known) return known;
  const hue = (hashRoute(shortName) * 137.508) % 360;
  return `hsl(${hue.toFixed(0)} ${FALLBACK_SATURATION}% ${FALLBACK_LIGHTNESS}%)`;
}

/** Map lines, markers, chips, and bullets share the route family color. */
export function routeMapColor(shortName: string): string {
  return routeFamilyColor(shortName);
}

function relativeLuminance(r: number, g: number, b: number): number {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

export function routeChipTextColor(routeColor: string): string {
  if (routeColor.startsWith("#")) {
    const hex = routeColor.slice(1);
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return relativeLuminance(r, g, b) > 0.45 ? "#111827" : "#ffffff";
  }
  const hsl = routeColor.match(/hsl\(\s*(\d+(?:\.\d+)?)\s+(\d+)%\s+(\d+)%\s*\)/);
  if (hsl) {
    const lightness = Number(hsl[3]);
    return lightness > 52 ? "#111827" : "#ffffff";
  }
  return "#ffffff";
}

export function groupRoutesForLegend(routes: string[]): Array<{
  label: string;
  routes: string[];
}> {
  const order = [
    "SIM 1",
    "SIM 2",
    "SIM 3 express",
    "SIM 4",
    "SIM 5–11",
    "SIM 15",
    "SIM 22–26",
    "SIM 30 / 32",
  ];
  const buckets = new Map<string, string[]>();
  for (const route of routes) {
    const label = routeLegendGroup(route);
    const list = buckets.get(label) ?? [];
    list.push(route);
    buckets.set(label, list);
  }
  const out: Array<{ label: string; routes: string[] }> = [];
  for (const label of order) {
    const list = buckets.get(label);
    if (list?.length) {
      out.push({ label, routes: sortSimRouteShortNames(list) });
      buckets.delete(label);
    }
  }
  for (const [label, list] of [...buckets.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    out.push({ label, routes: sortSimRouteShortNames(list) });
  }
  return out;
}

/** Legend chip order (corridor order, no section headers in UI). */
export function legendRouteOrder(routes: string[]): string[] {
  return groupRoutesForLegend(routes).flatMap((g) => g.routes);
}
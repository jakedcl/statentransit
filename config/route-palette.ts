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

export function relativeLuminance(r: number, g: number, b: number): number {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

function parseRouteColorRgb(routeColor: string): [number, number, number] | null {
  if (routeColor.startsWith("#") && routeColor.length === 7) {
    const hex = routeColor.slice(1);
    const n = parseInt(hex, 16);
    if (Number.isNaN(n)) return null;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const hsl = routeColor.match(
    /hsl\(\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%\s*\)/,
  );
  if (!hsl) return null;
  const h = Number(hsl[1]) / 360;
  const s = Number(hsl[2]) / 100;
  const l = Number(hsl[3]) / 100;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t: number) => {
    const x = (t + 1) % 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  return [
    Math.round(channel(h + 1 / 3) * 255),
    Math.round(channel(h) * 255),
    Math.round(channel(h - 1 / 3) * 255),
  ];
}

const PILL_TEXT = [
  { hex: "#ffffff", rgb: [255, 255, 255] as const },
  { hex: "#111827", rgb: [17, 24, 39] as const },
];

/** WCAG contrast ratio between two sRGB colors (1–21). */
export function contrastRatio(
  a: [number, number, number],
  b: [number, number, number],
): number {
  const l1 = relativeLuminance(a[0], a[1], a[2]);
  const l2 = relativeLuminance(b[0], b[1], b[2]);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Pick white or near-black label text for route-colored pills (target WCAG AA 4.5:1). */
export function routeChipTextColor(routeColor: string): string {
  const bg = parseRouteColorRgb(routeColor);
  if (!bg) return "#ffffff";
  let best = PILL_TEXT[0].hex;
  let bestRatio = 0;
  for (const candidate of PILL_TEXT) {
    const ratio = contrastRatio(bg, [...candidate.rgb]);
    if (ratio > bestRatio) {
      bestRatio = ratio;
      best = candidate.hex;
    }
  }
  return best;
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
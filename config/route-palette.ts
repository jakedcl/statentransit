import { shortRouteName } from "./route-identity.ts";
import { sortSimRouteShortNames } from "./scope.ts";

/**
 * Staten Island Express Bus colors and legend groups from the MTA map (Sept 2025).
 * https://mta.info/map/5381 — sole source for route color and group membership.
 */
export type MtaRouteGroup = {
  id: string;
  /** Legend section label (distinct within the map). */
  label: string;
  manhattanSection: "Downtown" | "Midtown";
  /** Optional qualifier on the MTA map (e.g. Greenwich Village, Madison/59). */
  manhattanQualifier?: string;
  color: string;
  routes: readonly string[];
};

export const MTA_ROUTE_GROUPS: readonly MtaRouteGroup[] = [
  {
    id: "downtown-blue",
    label: "Downtown – Blue",
    manhattanSection: "Downtown",
    color: "#1575C5",
    routes: ["SIM1", "SIM1C", "SIM2", "SIM4", "SIM4C", "SIM4X", "SIM32", "SIM34"],
  },
  {
    id: "downtown-light-blue",
    label: "Downtown – Light blue",
    manhattanSection: "Downtown",
    color: "#4DC6F4",
    routes: ["SIM5", "SIM15", "SIM35"],
  },
  {
    id: "downtown-greenwich-lime",
    label: "Downtown (Greenwich Village) – Lime",
    manhattanSection: "Downtown",
    manhattanQualifier: "Greenwich Village",
    color: "#99D420",
    routes: ["SIM7", "SIM9", "SIM33", "SIM33C"],
  },
  {
    id: "midtown-orange",
    label: "Midtown – Orange",
    manhattanSection: "Midtown",
    color: "#F9A70D",
    routes: ["SIM8", "SIM8X", "SIM22", "SIM25", "SIM26", "SIM30"],
  },
  {
    id: "midtown-madison-pink",
    label: "Midtown (Madison/59) – Pink",
    manhattanSection: "Midtown",
    manhattanQualifier: "Madison/59",
    color: "#EA72C0",
    routes: ["SIM23", "SIM24"],
  },
  {
    id: "midtown-red",
    label: "Midtown – Red",
    manhattanSection: "Midtown",
    color: "#ED1C24",
    routes: ["SIM6", "SIM11", "SIM31"],
  },
  {
    id: "midtown-purple",
    label: "Midtown – Purple",
    manhattanSection: "Midtown",
    color: "#8C2B99",
    routes: ["SIM3", "SIM3C", "SIM10"],
  },
] as const;

const UNKNOWN_GROUP_LABEL = "Other";
const FALLBACK_ROUTE_COLOR = "#374151";

const ROUTE_TO_GROUP = new Map<string, MtaRouteGroup>();
const ROUTE_TO_COLOR = new Map<string, string>();

for (const group of MTA_ROUTE_GROUPS) {
  for (const route of group.routes) {
    if (ROUTE_TO_GROUP.has(route)) {
      throw new Error(`Route ${route} appears in more than one MTA group`);
    }
    ROUTE_TO_GROUP.set(route, group);
    ROUTE_TO_COLOR.set(route, group.color);
  }
}

/** Group colors keyed by legend label (for contrast checks and tooling). */
export const ROUTE_GROUP_COLORS: Record<string, string> = Object.fromEntries(
  MTA_ROUTE_GROUPS.map((g) => [g.label, g.color]),
);

/** @deprecated Use ROUTE_GROUP_COLORS or routeMapColor; kept for older imports in tests during migration. */
export const ROUTE_FAMILY_COLORS = ROUTE_GROUP_COLORS;

const FALLBACK_SATURATION = 76;
const FALLBACK_LIGHTNESS = 36;

function hashRoute(shortName: string): number {
  let h = 0;
  for (let i = 0; i < shortName.length; i++) {
    h = (h * 31 + shortName.charCodeAt(i)) >>> 0;
  }
  return h;
}

function fallbackColor(shortName: string): string {
  const hue = (hashRoute(shortName) * 137.508) % 360;
  return `hsl(${hue.toFixed(0)} ${FALLBACK_SATURATION}% ${FALLBACK_LIGHTNESS}%)`;
}

export function routeGroupForRoute(shortName: string): MtaRouteGroup | null {
  return ROUTE_TO_GROUP.get(shortName) ?? null;
}

/** Legend group label for a route (MTA corridor). */
export function routeLegendGroup(shortName: string): string {
  return ROUTE_TO_GROUP.get(shortName)?.label ?? UNKNOWN_GROUP_LABEL;
}

export function routeUsesPaletteFallback(shortName: string): boolean {
  return !ROUTE_TO_GROUP.has(shortName);
}

export function routeFamilyColor(shortName: string): string {
  return routeMapColor(shortName);
}

/** Map lines, markers, chips, and bullets share the MTA route color. */
export function routeMapColor(ref: string): string {
  const shortName = shortRouteName(ref);
  const known = ROUTE_TO_COLOR.get(shortName);
  if (known) return known;
  const m = shortName.match(/^SIM(\d+)/);
  if (m) return FALLBACK_ROUTE_COLOR;
  return fallbackColor(shortName);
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
  { hex: "#000000", rgb: [0, 0, 0] as const },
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

/**
 * White wins from this contrast up, even where black scores higher. Set for the MTA red
 * (4.4:1), where white reads better; every other group color still meets WCAG AA (4.5:1).
 */
export const WHITE_LABEL_MIN_CONTRAST = 4.3;

/** Pick white or near-black label text for route-colored pills and bus markers. */
export function routeChipTextColor(routeColor: string): string {
  const bg = parseRouteColorRgb(routeColor);
  if (!bg) return "#ffffff";
  if (contrastRatio(bg, [255, 255, 255]) >= WHITE_LABEL_MIN_CONTRAST) return "#ffffff";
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
  const present = new Set(routes);
  const out: Array<{ label: string; routes: string[] }> = [];
  for (const group of MTA_ROUTE_GROUPS) {
    const inGroup = group.routes.filter((r) => present.has(r));
    if (inGroup.length) {
      out.push({ label: group.label, routes: sortSimRouteShortNames(inGroup) });
    }
  }
  const other = routes.filter((r) => routeLegendGroup(r) === UNKNOWN_GROUP_LABEL);
  if (other.length) {
    out.push({ label: UNKNOWN_GROUP_LABEL, routes: sortSimRouteShortNames(other) });
  }
  return out;
}

/** Legend chip order (MTA group order, routes sorted within each group). */
export function legendRouteOrder(routes: string[]): string[] {
  return groupRoutesForLegend(routes).flatMap((g) => g.routes);
}

/** Every SIM route listed in GTFS timetable data. */
export function allMtaPaletteRoutes(): string[] {
  return [...ROUTE_TO_COLOR.keys()].sort();
}
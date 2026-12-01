const ACCENT_COLORS: Record<string, string> = {
  SIM3: "#0077C8",
  SIM3C: "#00A160",
  SIM31: "#9B4097",
  SIM33: "#E2231A",
  SIM33C: "#EE4B2B",
  SIM34: "#2850AD",
  SIM35: "#B933AD",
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

export function routeMapColor(shortName: string): string {
  const known = ACCENT_COLORS[shortName];
  if (known) return known;
  const hue = (hashRoute(shortName) * 137.508) % 360;
  return `hsl(${hue.toFixed(0)} ${FALLBACK_SATURATION}% ${FALLBACK_LIGHTNESS}%)`;
}

export function routeChipTextColor(routeColor: string): string {
  if (routeColor.startsWith("#")) {
    const hex = routeColor.slice(1);
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return lum > 0.55 ? "#111827" : "#ffffff";
  }
  return "#ffffff";
}

/** Corridor labels for the scrollable legend (phone-friendly grouping). */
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
  if (/^SIM[5-9]$/.test(shortName) || shortName === "SIM11") return "SIM 5–11";
  if (shortName === "SIM15") return "SIM 15";
  if (/^SIM2[2-6]$/.test(shortName)) return "SIM 22–26";
  if (shortName === "SIM30" || shortName === "SIM32") return "SIM 30 / 32";
  const m = shortName.match(/^SIM(\d+)/);
  if (m) return `SIM ${m[1]}`;
  return "Other";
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
      out.push({ label, routes: list.sort() });
      buckets.delete(label);
    }
  }
  for (const [label, list] of [...buckets.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    out.push({ label, routes: list.sort() });
  }
  return out;
}
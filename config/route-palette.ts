/**
 * Distinct, map-friendly colors per route short name.
 * Falls back to a golden-angle hue when a route is not listed (future agencies).
 */
const ROUTE_COLORS: Record<string, string> = {
  SIM3: "#0077C8",
  SIM3C: "#00A160",
  SIM31: "#9B4097",
  SIM33: "#E2231A",
  SIM33C: "#EE4B2B",
  SIM34: "#2850AD",
  SIM35: "#B933AD",
};

const FALLBACK_SATURATION = 78;
const FALLBACK_LIGHTNESS = 38;

function hashRoute(shortName: string): number {
  let h = 0;
  for (let i = 0; i < shortName.length; i++) {
    h = (h * 31 + shortName.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function routeMapColor(shortName: string): string {
  const known = ROUTE_COLORS[shortName];
  if (known) return known;
  const hue = (hashRoute(shortName) * 137.5) % 360;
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
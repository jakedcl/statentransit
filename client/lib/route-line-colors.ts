/** Routes that are not running (default map + legend): cool grey, quiet on the white boroughs. */
export const INACTIVE_LINE_COLOR = "#bcc7d8";

function parseColor(color: string): [number, number, number] | null {
  if (color.startsWith("#") && color.length === 7) {
    const n = parseInt(color.slice(1), 16);
    if (Number.isNaN(n)) return null;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = color.match(/hsl\(\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%\s*\)/);
  if (!m) return null;
  const h = Number(m[1]) / 360;
  const s = Number(m[2]) / 100;
  const l = Number(m[3]) / 100;
  return hslToRgb(h, s, l);
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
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

function rgbToHsl([r, g, b]: [number, number, number]): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === rn
      ? ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6
      : max === gn
        ? ((bn - rn) / d + 2) / 6
        : ((rn - gn) / d + 4) / 6;
  return [h, s, l];
}

const MUTE_SATURATION = 0.42;
const MUTE_LIGHTEN = 0.5;
const INACTIVE_ROUTE_SATURATION = 0.58;
const INACTIVE_ROUTE_LIGHTEN = 0.32;

/** Running lines while another route is highlighted (never neutral grey). */
export function mutedColor(color: string): string {
  const rgb = parseColor(color);
  if (!rgb) return color;
  const [h, s, l] = rgbToHsl(rgb);
  const [r, g, b] = hslToRgb(h, s * MUTE_SATURATION, l + (0.8 - l) * MUTE_LIGHTEN);
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/** Idle lines when the Route colors pill is on (hue-visible, not selection-wash). */
export function inactiveRouteColor(color: string): string {
  const rgb = parseColor(color);
  if (!rgb) return color;
  const [h, s, l] = rgbToHsl(rgb);
  const [r, g, b] = hslToRgb(
    h,
    s * INACTIVE_ROUTE_SATURATION,
    l + (0.72 - l) * INACTIVE_ROUTE_LIGHTEN,
  );
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}
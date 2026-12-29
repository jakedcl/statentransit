/** Tap target (px); visual disc may be smaller inside this box. */
export const BUS_MARKER_HIT_PX = 44;

/** Default disc diameter at {@link BUS_MARKER_REF_ZOOM} (px). Big enough to read the route on a phone. */
export const BUS_MARKER_VISUAL_PX = 29;

/** Map zoom at which {@link BUS_MARKER_VISUAL_PX} applies before zoom scaling. */
export const BUS_MARKER_REF_ZOOM = 12;

const FINE_ZOOM_SCALE_MIN = 0.9;
const FINE_ZOOM_SCALE_MAX = 1.3;
const FINE_ZOOM_SCALE_AT = { low: 9, high: 16 } as const;

/** Island-wide: buses crowd together, so shrink them hard at and below the ramp start. */
export const BUS_MARKER_LOW_ZOOM_MIN_SCALE = 0.62;
export const BUS_MARKER_LOW_ZOOM_RAMP_START = 10.5;
/** Neighborhood view: labels must be readable on a phone from here in. */
const LOW_ZOOM_READABLE_AT = 12;
const LOW_ZOOM_READABLE_SCALE = 0.8875;
export const BUS_MARKER_LOW_ZOOM_FULL_AT = 15;

export type BusMarkerLabelTier = "single" | "double" | "tight" | "mini";

/** Font size as a fraction of the scaled disc diameter (unitless). */
export const BUS_MARKER_LABEL_RATIO: Record<BusMarkerLabelTier, number> = {
  single: 0.52,
  double: 0.42,
  tight: 0.35,
  mini: 0.29,
};

/** Trailing express letter (C/X) size relative to the main label em box. */
export const BUS_MARKER_SUFFIX_EM = 0.76;

const BOLD_DIGIT_WIDTH_EM = 0.56;
/** White ring on one side of the disc; thins with the disc (see .bus-marker-disc in map.css). */
const DISC_RING_PX = 2;
const DISC_INNER_PADDING_RATIO = 0.1;

/** Fine zoom tweak: a bit smaller zoomed out, noticeably larger zoomed in. */
export function busMarkerFineZoomScale(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  const t = Math.min(
    1,
    Math.max(0, (zoom - FINE_ZOOM_SCALE_AT.low) / (FINE_ZOOM_SCALE_AT.high - FINE_ZOOM_SCALE_AT.low)),
  );
  return FINE_ZOOM_SCALE_MIN + t * (FINE_ZOOM_SCALE_MAX - FINE_ZOOM_SCALE_MIN);
}

export function busMarkerLowZoomScale(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  if (zoom >= BUS_MARKER_LOW_ZOOM_FULL_AT) return 1;
  if (zoom <= BUS_MARKER_LOW_ZOOM_RAMP_START) return BUS_MARKER_LOW_ZOOM_MIN_SCALE;
  if (zoom < LOW_ZOOM_READABLE_AT) {
    const t =
      (zoom - BUS_MARKER_LOW_ZOOM_RAMP_START) /
      (LOW_ZOOM_READABLE_AT - BUS_MARKER_LOW_ZOOM_RAMP_START);
    return (
      BUS_MARKER_LOW_ZOOM_MIN_SCALE +
      t * (LOW_ZOOM_READABLE_SCALE - BUS_MARKER_LOW_ZOOM_MIN_SCALE)
    );
  }
  const t = (zoom - LOW_ZOOM_READABLE_AT) / (BUS_MARKER_LOW_ZOOM_FULL_AT - LOW_ZOOM_READABLE_AT);
  return LOW_ZOOM_READABLE_SCALE + t * (1 - LOW_ZOOM_READABLE_SCALE);
}

/** Multiplier for visual size (disc, arrow, label). */
export function busMarkerZoomScale(zoom: number): number {
  return busMarkerFineZoomScale(zoom) * busMarkerLowZoomScale(zoom);
}

export function busMarkerVisualPx(zoom: number): number {
  return BUS_MARKER_VISUAL_PX * busMarkerZoomScale(zoom);
}

export function busMarkerLabelFontPx(
  zoom: number,
  tier: BusMarkerLabelTier,
): number {
  return busMarkerVisualPx(zoom) * BUS_MARKER_LABEL_RATIO[tier];
}

export function busMarkerLabelTierForBody(body: string): BusMarkerLabelTier {
  if (body.length <= 1) return "single";
  if (body.length === 2) return "double";
  if (body.length === 3) return "tight";
  return "mini";
}

export function busMarkerLabelTierForText(label: string): BusMarkerLabelTier {
  return busMarkerLabelTierForBody(label);
}

export function busMarkerLabelCssClass(tier: BusMarkerLabelTier): string {
  if (tier === "single") return "";
  return `bus-marker-code--${tier}`;
}

/** Conservative width check: bold figures inside the disc with padding. */
export function busMarkerLabelFitsDisc(
  zoom: number,
  body: string,
  suffix: string | null,
  tier: BusMarkerLabelTier,
): boolean {
  const inner = busMarkerVisualPx(zoom) - 2 * DISC_RING_PX * Math.min(1, busMarkerZoomScale(zoom));
  if (inner <= 0) return false;
  const pad = inner * DISC_INNER_PADDING_RATIO;
  const maxWidth = inner - 2 * pad;
  const mainPx = busMarkerLabelFontPx(zoom, tier);
  let widthEm = body.length * BOLD_DIGIT_WIDTH_EM;
  if (suffix) {
    widthEm =
      body.length * BOLD_DIGIT_WIDTH_EM +
      BUS_MARKER_SUFFIX_EM * BOLD_DIGIT_WIDTH_EM;
  }
  return mainPx * widthEm <= maxWidth;
}

/** CSS custom properties for the map host (single source for marker sizing). */
export function busMarkerCssVars(zoom: number): Record<string, string> {
  const zoomScale = busMarkerZoomScale(zoom);
  return {
    "--bus-marker-hit": `${BUS_MARKER_HIT_PX}px`,
    "--bus-marker-visual": `${BUS_MARKER_VISUAL_PX}px`,
    "--bus-marker-zoom-scale": String(zoomScale),
    "--bus-marker-label-ratio-single": String(BUS_MARKER_LABEL_RATIO.single),
    "--bus-marker-label-ratio-double": String(BUS_MARKER_LABEL_RATIO.double),
    "--bus-marker-label-ratio-tight": String(BUS_MARKER_LABEL_RATIO.tight),
    "--bus-marker-label-ratio-mini": String(BUS_MARKER_LABEL_RATIO.mini),
    "--bus-marker-suffix-em": String(BUS_MARKER_SUFFIX_EM),
  };
}
/** Tap target (px); visual disc may be smaller inside this box. */
export const BUS_MARKER_HIT_PX = 32;

/** Default disc diameter at {@link BUS_MARKER_REF_ZOOM} (px). ~65% of legacy 32px markers. */
export const BUS_MARKER_VISUAL_PX = 22;

/** Map zoom at which {@link BUS_MARKER_VISUAL_PX} applies before zoom scaling. */
export const BUS_MARKER_REF_ZOOM = 12;

const ZOOM_SCALE_MIN = 0.88;
const ZOOM_SCALE_MAX = 1.12;
const ZOOM_SCALE_AT = { low: 9, high: 16 } as const;

/** Multiplier for visual size: slightly smaller zoomed out, slightly larger zoomed in. */
export function busMarkerZoomScale(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  const t = Math.min(
    1,
    Math.max(0, (zoom - ZOOM_SCALE_AT.low) / (ZOOM_SCALE_AT.high - ZOOM_SCALE_AT.low)),
  );
  return ZOOM_SCALE_MIN + t * (ZOOM_SCALE_MAX - ZOOM_SCALE_MIN);
}

export function busMarkerVisualPx(zoom: number): number {
  return BUS_MARKER_VISUAL_PX * busMarkerZoomScale(zoom);
}

/** CSS custom properties for the map host (single source for marker sizing). */
export function busMarkerCssVars(zoom: number): Record<string, string> {
  return {
    "--bus-marker-hit": `${BUS_MARKER_HIT_PX}px`,
    "--bus-marker-visual": `${BUS_MARKER_VISUAL_PX}px`,
    "--bus-marker-zoom-scale": String(busMarkerZoomScale(zoom)),
  };
}
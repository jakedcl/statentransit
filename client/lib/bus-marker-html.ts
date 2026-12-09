import {
  routeMarkerLabel,
  routeMarkerLabelSizeClass,
} from "../../config/route-marker-label";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Heading arrow: a bold arrowhead in the route color with a white outline, drawn under
 * the disc so its base tucks into the badge. Points up before rotation; it extends
 * 7px past the 32px disc, in the root's own coordinate space (overflow visible).
 */
const BEARING_ARROW_SVG = `<svg class="bus-marker-arrow" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path d="M16 -7.5 L27.5 6.5 L16 2.5 L4.5 6.5 Z"/></svg>`;

export function buildNetworkBusMarkerHtml(options: {
  routeShort: string;
  color: string;
  bearing: number | null;
  selected?: boolean;
}): string {
  const label = routeMarkerLabel(options.routeShort);
  const sizeClass = routeMarkerLabelSizeClass(label);
  const bearing =
    options.bearing != null && Number.isFinite(options.bearing)
      ? options.bearing
      : null;
  const selectedClass = options.selected ? " bus-marker--selected" : "";
  const ariaLabel = label || options.routeShort;

  return `<div class="bus-marker-root${selectedClass}" style="--bus-color:${escapeHtml(options.color)}">
  ${
    bearing != null
      ? `<span class="bus-marker-bearing" style="transform:rotate(${bearing}deg)" aria-hidden="true">${BEARING_ARROW_SVG}</span>`
      : ""
  }
  <span class="bus-marker-disc" title="${escapeHtml(options.routeShort)}" role="img" aria-label="${escapeHtml(ariaLabel)}">
    <span class="bus-marker-code ${sizeClass}">${escapeHtml(label)}</span>
  </span>
</div>`;
}

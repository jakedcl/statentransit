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
      ? `<span class="bus-marker-bearing" style="transform:rotate(${bearing}deg)" aria-hidden="true"></span>`
      : ""
  }
  <span class="bus-marker-disc" title="${escapeHtml(options.routeShort)}" role="img" aria-label="${escapeHtml(ariaLabel)}">
    <span class="bus-marker-code ${sizeClass}">${escapeHtml(label)}</span>
  </span>
</div>`;
}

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
}): string {
  const label = routeMarkerLabel(options.routeShort);
  const sizeClass = routeMarkerLabelSizeClass(label);
  const bearing =
    options.bearing != null && Number.isFinite(options.bearing)
      ? options.bearing
      : null;

  return `<div class="network-bus-marker-root" style="--bus-color:${escapeHtml(options.color)}">
  ${
    bearing != null
      ? `<span class="network-bus-marker-bearing" style="transform:rotate(${bearing}deg)" aria-hidden="true"></span>`
      : ""
  }
  <span class="network-bus-marker-disc" title="${escapeHtml(options.routeShort)}">
    <span class="network-bus-marker-label ${sizeClass}">${escapeHtml(label)}</span>
  </span>
</div>`;
}
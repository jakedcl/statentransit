import { routeLabel } from "./route-display";
import {
  busMarkerLabelCssClass,
  busMarkerLabelTierForBody,
  busMarkerLabelTierForText,
} from "../../config/bus-marker";
import {
  routeMarkerLabelParts,
} from "../../config/route-marker-label";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const BEARING_ARROW_SVG = `<svg class="bus-marker-arrow" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path d="M16 -12 L30.5 8 L16 3.5 L1.5 8 Z"/></svg>`;

function busMarkerLabelInnerHtml(label: string): string {
  const parts = routeMarkerLabelParts(label);
  const tier = parts.suffix
    ? busMarkerLabelTierForBody(parts.body)
    : busMarkerLabelTierForText(label);
  const sizeClass = busMarkerLabelCssClass(tier).trim();

  if (parts.suffix) {
    return `<span class="bus-marker-code bus-marker-code--suffix${sizeClass ? ` ${sizeClass}` : ""}"><span class="bus-marker-code__main">${escapeHtml(parts.body)}</span><span class="bus-marker-code__suffix" aria-hidden="true">${escapeHtml(parts.suffix)}</span></span>`;
  }
  return `<span class="bus-marker-code${sizeClass ? ` ${sizeClass}` : ""}">${escapeHtml(label)}</span>`;
}

export function buildNetworkBusMarkerHtml(options: {
  routeShort: string;
  color: string;
  labelColor?: string;
  bearing: number | null;
  selected?: boolean;
  idle?: boolean;
}): string {
  const label = routeLabel(options.routeShort, true);
  const bearing =
    options.bearing != null && Number.isFinite(options.bearing)
      ? options.bearing
      : null;
  const selectedClass = options.selected ? " bus-marker--selected" : "";
  const idleClass = options.idle ? " bus-marker--idle" : "";
  const labelColor = options.labelColor ?? "var(--c-on-accent)";
  const ariaLabel = label || options.routeShort;

  return `<div class="bus-marker-root${selectedClass}${idleClass}" style="--bus-color:${escapeHtml(options.color)};--bus-label-color:${escapeHtml(labelColor)}">
  ${
    bearing != null
      ? `<span class="bus-marker-bearing" style="transform:rotate(${bearing}deg)" aria-hidden="true">${BEARING_ARROW_SVG}</span>`
      : ""
  }
  <span class="bus-marker-disc" title="${escapeHtml(options.routeShort)}" role="img" aria-label="${escapeHtml(ariaLabel)}">
    ${busMarkerLabelInnerHtml(label)}
  </span>
</div>`;
}
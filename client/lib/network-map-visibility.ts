import type { FilterSpecification } from "maplibre-gl";
import {
  routeVisibilityFilter,
  stopVisibilityFilter,
} from "./network-map-filters";

const CHEVRON_LAYER_BASES: Record<string, FilterSpecification> = {
  "network-chevrons": [
    "all",
    ["has", "route"],
    ["any", ["==", ["get", "kind"], "solid"], ["==", ["get", "bi"], 0]],
  ],
  "network-chevrons-bi": ["==", ["get", "bi"], 1],
};

const LINE_LAYERS = [
  "network-line-solid",
  "network-line-shared",
  "network-chevrons",
  "network-chevrons-bi",
] as const;

/** Apply legend visibility without rebuilding GeoJSON sources. */
export function applyNetworkRouteVisibility(
  map: import("maplibre-gl").Map,
  hidden: Set<string>,
) {
  const routeFilter = routeVisibilityFilter(hidden);
  const bases = baseLineLayerFilters();
  for (const id of LINE_LAYERS) {
    if (!map.getLayer(id)) continue;
    const base: FilterSpecification =
      CHEVRON_LAYER_BASES[id] ?? bases[id as keyof typeof bases];
    if (routeFilter === null) map.setFilter(id, base);
    else map.setFilter(id, ["all", base, routeFilter] as FilterSpecification);
  }
  if (map.getLayer("network-stop-circles")) {
    map.setFilter("network-stop-circles", stopVisibilityFilter(hidden));
  }
}

export function baseLineLayerFilters(): Record<string, FilterSpecification> {
  return {
    "network-line-solid": ["==", ["get", "kind"], "solid"],
    "network-line-shared": ["==", ["get", "kind"], "shared"],
  };
}
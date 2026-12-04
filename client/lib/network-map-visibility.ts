import type { FilterSpecification } from "maplibre-gl";
import {
  routeVisibilityFilter,
  stopVisibilityFilter,
} from "./network-map-filters";

const LINE_LAYERS = [
  "network-line-solid",
  "network-line-shared",
  "network-chevrons",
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
      id === "network-chevrons" ? ["has", "route"] : bases[id];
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
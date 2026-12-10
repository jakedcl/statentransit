import type { FeatureCollection } from "geojson";

/** Filters line features by route (e.g. direction filter); not used to hide idle lines. */
export function filterLineFeaturesByRouteVisibility(
  lines: FeatureCollection,
  routeVisible: (route: string) => boolean,
): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: lines.features.filter((f) =>
      routeVisible(String(f.properties?.route ?? "")),
    ),
  };
}

export function filterStopFeaturesByRouteVisibility(
  stops: FeatureCollection,
  routeVisible: (route: string) => boolean,
): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: stops.features.filter((f) => {
      const routes = f.properties?.routes;
      if (!Array.isArray(routes)) return true;
      return routes.some((r) => routeVisible(String(r)));
    }),
  };
}
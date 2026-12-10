import type { FeatureCollection } from "geojson";

/**
 * When this returns non-null, map lines/stops for routes that fail the predicate
 * should be omitted (not drawn). `null` means draw everything (unknown activity
 * or user chose to show inactive lines grey).
 */
export function routeVisibilityOnMap(
  activeRoutes: ReadonlySet<string> | null,
  showInactiveLines: boolean,
  selectedRoute: string | null,
): ((route: string) => boolean) | null {
  if (!activeRoutes || activeRoutes.size === 0 || showInactiveLines) return null;
  return (route) => activeRoutes.has(route) || route === selectedRoute;
}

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
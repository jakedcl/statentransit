/**
 * Line filter for map GeoJSON. `allowed` comes from `lineFilterPredicate`
 * (`config/line-filter.ts`); `undefined` means no filter and returns the input as is.
 */
export function filterLineFeaturesByRoutes(
  lines: GeoJSON.FeatureCollection,
  allowed: ((route: string) => boolean) | undefined,
): GeoJSON.FeatureCollection {
  if (!allowed) return lines;
  return {
    type: "FeatureCollection",
    features: lines.features.filter((f) => allowed(String(f.properties?.route ?? ""))),
  };
}

/** Stop features list their boardable routes in `routes`; keep stops with a picked one. */
export function filterStopFeaturesByRoutes(
  stops: GeoJSON.FeatureCollection,
  allowed: ((route: string) => boolean) | undefined,
): GeoJSON.FeatureCollection {
  if (!allowed) return stops;
  return {
    type: "FeatureCollection",
    features: stops.features.filter((f) => {
      const routes = f.properties?.routes;
      return Array.isArray(routes) && routes.some((r) => allowed(String(r)));
    }),
  };
}

/**
 * Shared streets are striped in the colors of their route set, so hidden routes must
 * leave the sets too. Positions stay put: line features point at sets by index.
 */
export function filterOverlapSetsByRoutes(
  sets: string[] | undefined,
  allowed: ((route: string) => boolean) | undefined,
): string[] | undefined {
  if (!allowed) return sets;
  return sets?.map((set) => set.split(" ").filter(allowed).join(" "));
}

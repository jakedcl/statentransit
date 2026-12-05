import type { FilterSpecification } from "maplibre-gl";

const ROUTE_LIST_SLOTS = 8;

function routesVisibleWhenAnyShown(hidden: Set<string>): FilterSpecification {
  const h = [...hidden];
  const checks: FilterSpecification[] = [];
  for (let i = 0; i < ROUTE_LIST_SLOTS; i++) {
    checks.push([
      "case",
      [">=", ["length", ["coalesce", ["get", "routes"], ["literal", []]]], i + 1],
      ["!", ["in", ["at", i, ["get", "routes"]], ["literal", h]]],
      false,
    ]);
  }
  return ["any", ...checks] as FilterSpecification;
}

/** Hide line/chevron features when every route on the feature is hidden. */
export function routeVisibilityFilter(
  hidden: Set<string>,
): FilterSpecification | boolean | null {
  if (hidden.size === 0) return null;
  const h = [...hidden];
  return [
    "case",
    ["has", "routes"],
    routesVisibleWhenAnyShown(hidden),
    ["!", ["in", ["get", "route"], ["literal", h]]],
  ] as FilterSpecification;
}

/** Show only features for one route id (route detail map). */
export function routeOnlyFilter(routeId: string): FilterSpecification {
  return [
    "case",
    ["has", "routes"],
    ["in", routeId, ["coalesce", ["get", "routes"], ["literal", [routeId]]]],
    ["==", ["get", "route"], routeId],
  ] as FilterSpecification;
}

const STOP_ROUTE_SLOTS = 8;

/** Hide stop when every route at the stop is hidden. */
export function stopVisibilityFilter(hidden: Set<string>): FilterSpecification {
  if (hidden.size === 0) return true;
  const h = [...hidden];
  const checks: FilterSpecification[] = [];
  for (let i = 0; i < STOP_ROUTE_SLOTS; i++) {
    checks.push([
      "case",
      [">=", ["length", ["get", "routes"]], i + 1],
      ["in", ["at", i, ["get", "routes"]], ["literal", h]],
      true,
    ]);
  }
  return ["!", ["all", ...checks]] as FilterSpecification;
}

/** Show stops that serve the given route. */
export function stopOnlyRouteFilter(routeId: string): FilterSpecification {
  const checks: FilterSpecification[] = [];
  for (let i = 0; i < STOP_ROUTE_SLOTS; i++) {
    checks.push([
      "case",
      [">=", ["length", ["get", "routes"]], i + 1],
      ["==", ["at", i, ["get", "routes"]], routeId],
      false,
    ]);
  }
  return ["any", ...checks] as FilterSpecification;
}
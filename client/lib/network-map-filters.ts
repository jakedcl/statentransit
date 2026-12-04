import type { FilterSpecification } from "maplibre-gl";

/** Hide line/chevron features whose `route` is in the hidden set. */
export function routeVisibilityFilter(
  hidden: Set<string>,
): FilterSpecification | boolean | null {
  if (hidden.size === 0) return null;
  return ["!", ["in", ["get", "route"], ["literal", [...hidden]]]];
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
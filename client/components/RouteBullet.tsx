import { isExpressRoute } from "../lib/format";

export function RouteBullet({
  route,
  large,
}: {
  route: string;
  large?: boolean;
}) {
  const express = isExpressRoute(route);
  return (
    <span
      class={`route-bullet ${express ? "route-bullet--express" : "route-bullet--local"} ${large ? "route-bullet--lg" : ""}`}
      aria-label={`Route ${route}`}
    >
      {route}
    </span>
  );
}
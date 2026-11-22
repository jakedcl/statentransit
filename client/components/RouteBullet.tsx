import { isExpressRoute } from "../lib/format";

export function RouteBullet({
  route,
  large,
  running = true,
}: {
  route: string;
  large?: boolean;
  running?: boolean;
}) {
  const express = isExpressRoute(route);
  const idle = !running;
  return (
    <span
      class={`route-bullet ${express ? "route-bullet--express" : "route-bullet--local"} ${large ? "route-bullet--lg" : ""} ${idle ? "route-bullet--idle" : ""}`}
      aria-label={`Route ${route}${idle ? ", not running now" : ""}`}
    >
      {route}
    </span>
  );
}
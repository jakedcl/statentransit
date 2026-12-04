import { routeChipTextColor, routeMapColor } from "@config/route-palette";
import { RouteBadge, routePageHref } from "./RouteBadge";

export function RouteBadgeLink({
  route,
  class: className,
  idle,
  id,
}: {
  route: string;
  class?: string;
  idle?: boolean;
  id?: string;
}) {
  const bg = routeMapColor(route);
  const fg = routeChipTextColor(bg);
  return (
    <a
      id={id}
      href={routePageHref(route)}
      class={`route-badge-link${className ? ` ${className}` : ""}`}
      aria-label={`Route ${route}${idle ? ", not running now" : ""}`}
    >
      <RouteBadge
        route={route}
        class={idle ? "route-badge--idle" : undefined}
        style={idle ? undefined : { background: bg, color: fg }}
      />
    </a>
  );
}
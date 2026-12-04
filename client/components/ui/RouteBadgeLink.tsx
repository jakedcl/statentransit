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
  return (
    <a
      id={id}
      href={routePageHref(route)}
      class={`route-badge-link${className ? ` ${className}` : ""}`}
      aria-label={`Route ${route}${idle ? ", not running now" : ""}`}
    >
      <RouteBadge route={route} class={idle ? "route-badge--idle" : undefined} />
    </a>
  );
}
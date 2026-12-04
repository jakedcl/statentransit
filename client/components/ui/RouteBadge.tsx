import type { JSX } from "preact";

export function RouteBadge({
  route,
  class: className,
  style,
}: {
  route: string;
  class?: string;
  style?: JSX.CSSProperties;
}) {
  return (
    <span class={`route-badge${className ? ` ${className}` : ""}`} style={style}>
      {route}
    </span>
  );
}

export function routePageHref(route: string): string {
  return `/route/${encodeURIComponent(route)}`;
}

export function stopPageHref(stopId: string): string {
  return `/stop/${encodeURIComponent(stopId)}`;
}
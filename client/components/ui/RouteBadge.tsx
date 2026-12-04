export function RouteBadge({
  route,
  class: className,
}: {
  route: string;
  class?: string;
}) {
  return (
    <span class={`route-badge${className ? ` ${className}` : ""}`}>{route}</span>
  );
}

export function routePageHref(route: string): string {
  return `/route/${encodeURIComponent(route)}`;
}

export function stopPageHref(stopId: string): string {
  return `/stop/${encodeURIComponent(stopId)}`;
}
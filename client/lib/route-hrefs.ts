export function routePageHref(route: string): string {
  return `/route/${encodeURIComponent(route)}`;
}

export function stopPageHref(stopId: string): string {
  return `/stop/${encodeURIComponent(stopId)}`;
}
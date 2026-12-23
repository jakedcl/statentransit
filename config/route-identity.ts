/** GTFS short name or SIRI LineRef, including both MTA agency spellings. */
export function shortRouteName(ref: string): string {
  const value = ref.trim();
  return value.slice(Math.max(value.lastIndexOf("_"), value.lastIndexOf(" ")) + 1).toUpperCase();
}

export function sameRoute(a: string, b: string): boolean {
  const route = shortRouteName(a);
  return route !== "" && route === shortRouteName(b);
}

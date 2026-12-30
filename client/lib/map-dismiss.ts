/** Skip the next HomeView auto-center (returning from a stop, route, or planner). */
let suppressHomeMapFocus = false;

export function suppressNextHomeMapFocus(): void {
  suppressHomeMapFocus = true;
}

export function consumeSuppressHomeMapFocus(): boolean {
  if (!suppressHomeMapFocus) return false;
  suppressHomeMapFocus = false;
  return true;
}
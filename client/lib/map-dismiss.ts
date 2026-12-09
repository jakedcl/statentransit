/** Skip the next HomeView auto-center (map click dismissed a detail selection). */
let suppressHomeMapFocus = false;

export function suppressNextHomeMapFocus(): void {
  suppressHomeMapFocus = true;
}

export function consumeSuppressHomeMapFocus(): boolean {
  if (!suppressHomeMapFocus) return false;
  suppressHomeMapFocus = false;
  return true;
}
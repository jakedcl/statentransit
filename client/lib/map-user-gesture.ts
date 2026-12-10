/** MapLibre only sets `originalEvent` for pointer, wheel, and touch driven camera changes. */
export function isUserInitiatedMapEvent(event: {
  originalEvent?: Event | null;
}): boolean {
  return event.originalEvent != null;
}
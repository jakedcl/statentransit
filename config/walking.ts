/** Walking pace for leave-now (about 1.3 m/s) plus one minute buffer. */
export const WALK_SPEED_M_PER_S = 1.3;
export const WALK_BUFFER_MINUTES = 1;

export function walkMinutesForDistance(meters: number): number {
  const rawMinutes = meters / WALK_SPEED_M_PER_S / 60;
  return Math.max(1, Math.ceil(rawMinutes) + WALK_BUFFER_MINUTES);
}

export function leaveInMinutes(
  busMinutesAway: number | null | undefined,
  walkMinutes: number,
): number | null {
  if (busMinutesAway === null || busMinutesAway === undefined) return null;
  return Math.max(0, Math.ceil(busMinutesAway - walkMinutes));
}

export function leaveNowLabel(leaveIn: number | null): string | null {
  if (leaveIn === null) return null;
  if (leaveIn <= 0) return "Leave now";
  return `Leave in ${leaveIn} min`;
}
/** True when the bus arrives well before you could walk there (one minute of slack). */
export function tooFarToCatch(
  busMinutesAway: number | null | undefined,
  walkMinutes: number,
): boolean {
  if (busMinutesAway === null || busMinutesAway === undefined) return false;
  return busMinutesAway < walkMinutes - 1;
}

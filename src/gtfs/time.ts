/** Parse GTFS HH:MM:SS (may exceed 24:00) into minutes from service-day midnight. */
export function gtfsTimeToMinutes(time: string): number {
  const [h, m, s] = time.split(":").map(Number);
  return h * 60 + m + (s || 0) / 60;
}

/** Minutes on the 0–24h clock for a GTFS service-day time (may exceed 24:00). */
export function minutesOnServiceDay(totalMinutes: number): number {
  return ((totalMinutes % (24 * 60)) + 24 * 60) % (24 * 60);
}

export type Clock12hOptions = {
  /** Omit trailing AM/PM (for compact ranges that share meridiem). */
  omitMeridiem?: boolean;
  /** Show whole hours without ":00" (e.g. "5 AM"). */
  compactHour?: boolean;
};

/** Shared 12-hour clock label for GTFS minutes-since-service-midnight. */
export function formatClock12h(
  totalMinutes: number,
  options: Clock12hOptions = {},
): string {
  const dayMinutes = minutesOnServiceDay(totalMinutes);
  let h = Math.floor(dayMinutes / 60);
  const min = Math.round(dayMinutes % 60);
  const am = h < 12;
  if (h === 0) h = 12;
  else if (h > 12) h -= 12;
  const mer = am ? "AM" : "PM";
  const body =
    options.compactHour && min === 0
      ? String(h)
      : `${h}:${min.toString().padStart(2, "0")}`;
  return options.omitMeridiem ? body : `${body} ${mer}`;
}

/** Format minutes-since-midnight on a calendar day as e.g. "5:52 AM". */
export function formatMinutesAmPm(totalMinutes: number): string {
  return formatClock12h(totalMinutes);
}
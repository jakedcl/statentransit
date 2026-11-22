/** Parse GTFS HH:MM:SS (may exceed 24:00) into minutes from service-day midnight. */
export function gtfsTimeToMinutes(time: string): number {
  const [h, m, s] = time.split(":").map(Number);
  return h * 60 + m + (s || 0) / 60;
}

/** Format minutes-since-midnight on a calendar day as e.g. "5:52 AM". */
export function formatMinutesAmPm(totalMinutes: number): string {
  const dayMinutes = ((totalMinutes % (24 * 60)) + 24 * 60) % (24 * 60);
  let h = Math.floor(dayMinutes / 60);
  const min = Math.round(dayMinutes % 60);
  const am = h < 12;
  if (h === 0) h = 12;
  else if (h > 12) h -= 12;
  return `${h}:${min.toString().padStart(2, "0")} ${am ? "AM" : "PM"}`;
}
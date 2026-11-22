/** Pill helper text when a route is not on its schedule window. */
export function shortcutScheduleLabel(firstBusLabel: string | null): string | null {
  if (!firstBusLabel) return null;
  if (firstBusLabel.includes("tomorrow")) {
  const time = firstBusLabel.replace(/\s+tomorrow$/i, "");
    return `first bus ${time} tomorrow`;
  }
  if (/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s/.test(firstBusLabel)) {
    const weekday = firstBusLabel.split(" ")[0];
    return `back ${weekday}`;
  }
  return `first bus ${firstBusLabel}`;
}
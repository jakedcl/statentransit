import { createContext } from "preact";

/** Only the nearby board uses this clock. Real timers and GPS freshness stay on device time. */
export const ScheduleClock = createContext<Date | undefined>(undefined);

const ny = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function nyInputValue(date: Date) {
  const p = Object.fromEntries(ny.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

// Round-trip both NYC offsets. Reject the spring gap and prefer the earlier fall occurrence.
export function parseNyInput(value: string) {
  for (const offset of ["-04:00", "-05:00"]) {
    const date = new Date(value + offset);
    if (Number.isFinite(date.getTime()) && nyInputValue(date) === value) return date;
  }
  return null;
}

export function coverageDate(ymd?: string) {
  return ymd?.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
}

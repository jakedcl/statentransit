const MINUTE = 60_000;

type ZoneFormats = {
  date: Intl.DateTimeFormat;
  hour: Intl.DateTimeFormat;
  parts: Intl.DateTimeFormat;
};

const formats = new Map<string, ZoneFormats>();

function zoneFormats(timeZone: string): ZoneFormats {
  let cached = formats.get(timeZone);
  if (!cached) {
    cached = {
      date: new Intl.DateTimeFormat("en-CA", { timeZone }),
      hour: new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23" }),
      parts: new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }),
    };
    formats.set(timeZone, cached);
  }
  return cached;
}

export const dateKey = (at: number, timeZone: string) => zoneFormats(timeZone).date.format(at);

/** Epoch ms of `minutes` after the start of a service day ("20261230"). GTFS counts from noon minus 12 hours. */
const dayStarts = new Map<string, number>();
export function dayStart(day: string, timeZone: string): number {
  const key = `${timeZone}|${day}`;
  let start = dayStarts.get(key);
  if (start === undefined) {
    const utcNoon = Date.UTC(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6), 12);
    const offsetHours = 12 - Number(zoneFormats(timeZone).hour.format(utcNoon));
    start = utcNoon + (offsetHours - 12) * 3_600_000;
    dayStarts.set(key, start);
  }
  return start;
}

function wallParts(at: number, timeZone: string) {
  const bag: Record<string, string> = {};
  for (const part of zoneFormats(timeZone).parts.formatToParts(at)) bag[part.type] = part.value;
  return {
    year: bag.year,
    month: bag.month,
    day: bag.day,
    hour: bag.hour,
    minute: bag.minute,
  };
}

function wallKey(at: number, timeZone: string): string {
  const p = wallParts(at, timeZone);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** Value for a datetime-local input, in the given time zone. */
export function toInput(at: number, timeZone: string): string {
  return wallKey(at, timeZone);
}

/**
 * Parse a datetime-local value as wall time in `timeZone`.
 * Independent of GTFS service-day start, so clock-change dates round-trip.
 * Nonexistent spring-forward times return null. Ambiguous fall-back times use the earlier instant.
 */
export function fromInput(value: string, timeZone: string): number | null {
  const m = value.match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/);
  if (!m) return null;
  const wanted = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`;
  const utcGuess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  const matches: number[] = [];
  for (let offsetMin = -14 * 60; offsetMin <= 14 * 60; offsetMin += 15) {
    const at = utcGuess - offsetMin * MINUTE;
    if (wallKey(at, timeZone) === wanted) matches.push(at);
  }
  if (!matches.length) return null;
  let earliest = matches[0];
  for (let i = 1; i < matches.length; i++) if (matches[i] < earliest) earliest = matches[i];
  return earliest;
}

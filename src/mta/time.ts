const NY_TZ = "America/New_York";
export const STALE_TRACKING_SECONDS = 90;

export function parseMtaDateTime(value: string | undefined | null): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function minutesBetween(
  fromIso: string,
  toIso: string,
): number | null {
  const from = parseMtaDateTime(fromIso);
  const to = parseMtaDateTime(toIso);
  if (!from || !to) return null;
  return Math.max(0, Math.round((to.getTime() - from.getTime()) / 60_000));
}

export function secondsBetween(
  fromIso: string,
  toIso: string,
): number | null {
  const from = parseMtaDateTime(fromIso);
  const to = parseMtaDateTime(toIso);
  if (!from || !to) return null;
  return Math.round((to.getTime() - from.getTime()) / 1000);
}

export function formatNyDateTime(iso: string | null | undefined): string | null {
  const date = parseMtaDateTime(iso);
  if (!date) return null;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: NY_TZ,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(date);
}

export function vehicleObservationAgeSeconds(
  recordedAt: string | null,
  responseTimestamp: string,
): number | null {
  if (!recordedAt) return null;
  return secondsBetween(recordedAt, responseTimestamp);
}

export function formatNyTime(iso: string | null | undefined): string | null {
  const date = parseMtaDateTime(iso);
  if (!date) return null;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: NY_TZ,
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}
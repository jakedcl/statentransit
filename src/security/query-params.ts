const MAX_AT_ISO_LENGTH = 64;

export type ParsedAt =
  | { ok: true; date: Date }
  | { ok: false; message: string };

/** Parse optional `at` query (ISO-8601). Rejects garbage before route handlers use the date. */
export function parseOptionalAtParam(raw: string | undefined): ParsedAt {
  if (raw === undefined || raw === "") {
    return { ok: true, date: new Date() };
  }
  const trimmed = raw.trim();
  if (!trimmed.length || trimmed.length > MAX_AT_ISO_LENGTH) {
    return { ok: false, message: "Invalid at: use an ISO-8601 timestamp." };
  }
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) {
    return { ok: false, message: "Invalid at: use an ISO-8601 timestamp." };
  }
  return { ok: true, date };
}

export type ParsedCoord =
  | { ok: true; value: number }
  | { ok: false; message: string };

export function parseLatParam(raw: string | undefined): ParsedCoord {
  return parseBoundedCoord(raw, -90, 90, "lat");
}

export function parseLonParam(raw: string | undefined): ParsedCoord {
  return parseBoundedCoord(raw, -180, 180, "lon");
}

function parseBoundedCoord(
  raw: string | undefined,
  min: number,
  max: number,
  name: string,
): ParsedCoord {
  if (raw === undefined || raw.trim() === "") {
    return { ok: false, message: `${name} required` };
  }
  const n = Number(raw);
  if (!Number.isFinite(n)) {
    return { ok: false, message: `${name} must be a number` };
  }
  if (Math.abs(n) > 1e6) {
    return { ok: false, message: `${name} out of range` };
  }
  if (n < min || n > max) {
    return { ok: false, message: `${name} out of range` };
  }
  return { ok: true, value: n };
}
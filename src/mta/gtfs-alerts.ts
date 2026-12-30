import type { ServiceAlert } from "./types";

const PLAIN_LANG = new Set(["en", "eng"]);

export type GtfsAlertsFeed = {
  entity?: unknown[];
};

type JsonRecord = Record<string, unknown>;

function asRecord(v: unknown): JsonRecord | null {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as JsonRecord)
    : null;
}

function plainTranslation(
  block: unknown,
): { text: string; language: string } | null {
  const rec = asRecord(block);
  const translations = Array.isArray(rec?.translation)
    ? rec.translation
    : [];
  for (const item of translations) {
    const t = asRecord(item);
    const language = String(t?.language ?? "");
    if (!PLAIN_LANG.has(language) || language.includes("html")) continue;
    const text = String(t?.text ?? "").trim();
    if (text) return { text, language };
  }
  for (const item of translations) {
    const t = asRecord(item);
    const language = String(t?.language ?? "");
    if (language.includes("html")) continue;
    const text = String(t?.text ?? "").trim();
    if (text) return { text, language };
  }
  return null;
}

export function parseGtfsBusAlerts(body: unknown): ServiceAlert[] {
  const feed = body as GtfsAlertsFeed;
  const entities = Array.isArray(feed.entity) ? feed.entity : [];
  const out: ServiceAlert[] = [];

  for (const raw of entities) {
    const entity = asRecord(raw);
    const alert = asRecord(entity?.alert);
    if (!alert) continue;

    const active = Array.isArray(alert.active_period)
      ? alert.active_period
      : [];
  const nowUnix = Math.floor(Date.now() / 1000);
    const activeNow = active.some((p) => {
      const period = asRecord(p);
      const start = Number(period?.start ?? 0);
      const end = Number(period?.end ?? 0);
      if (start && nowUnix < start) return false;
      if (end && nowUnix > end) return false;
      return true;
    });
    if (active.length > 0 && !activeNow) continue;

    const header = plainTranslation(alert.header_text)?.text ?? "";
    if (!header) continue;

    const description =
      plainTranslation(alert.description_text)?.text ?? header;

    const informed = Array.isArray(alert.informed_entity)
      ? alert.informed_entity
      : [];
    const routes = informed
      .map((row) => {
        const r = asRecord(row);
        return String(r?.route_id ?? "").trim();
      })
      .filter(Boolean);

    const situationId = String(entity?.id ?? header).slice(0, 120);
    out.push({
      situationId,
      summary: header,
      description,
      creationTime: null,
      publicationStart: null,
      publicationEnd: null,
      affectedLineRefs: routes.length
        ? routes
        : informed
            .map((row) => String(asRecord(row)?.agency_id ?? ""))
            .filter(Boolean),
      agencyId: "mta-nyct-sim",
    });
  }

  return out;
}

export function filterAlertsForRoutes(
  alerts: ServiceAlert[],
  routeShortNames: string[],
): ServiceAlert[] {
  const wanted = new Set(routeShortNames.map((r) => r.toUpperCase()));
  return alerts.filter((alert) =>
    alert.affectedLineRefs.some((ref) => wanted.has(ref.toUpperCase())),
  );
}
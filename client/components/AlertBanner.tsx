import { alertsForLines, formatAlertSummaryForDisplay } from "../lib/alert-display";
import { useState } from "preact/hooks";
import type { ServiceAlert } from "../lib/types";
import { alertPillLabel } from "../lib/alert-label";
import { AlertSheet } from "./AlertSheet";
import { useLingering } from "../lib/motion";

export function AlertBanner({
  alerts,
  lineFilter,
  useSheet,
}: {
  alerts: ServiceAlert[];
  lineFilter?: string[];
  useSheet?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const sheet = useLingering(open || null);

  const filtered = alertsForLines(alerts, lineFilter);
  if (!filtered.length) return null;

  const label = alertPillLabel(filtered);
  const routeHint = lineFilter?.[0];

  return (
    <div class="alert-banner alert-banner--pill" role="status">
      <button
        type="button"
        class="alert-pill alert-banner-pill"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`${label}. Show service alert details.`}
      >
        <span class="alert-pill-icon" aria-hidden="true">
          !
        </span>
        <span class="alert-pill-text">{label}</span>
      </button>
      {open && !useSheet ? (
        <div class="alert-banner-detail">
          {filtered.map((a) => (
            <p key={a.situationId}>{formatAlertSummaryForDisplay(a.summary)}</p>
          ))}
        </div>
      ) : null}
      {sheet.shown && useSheet ? (
        <AlertSheet
          alerts={filtered}
          route={routeHint}
          closing={sheet.closing}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </div>
  );
}
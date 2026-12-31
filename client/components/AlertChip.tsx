import { alertsForLines } from "../lib/alert-display";
import { useState } from "preact/hooks";
import type { ServiceAlert } from "../lib/types";
import { alertPillLabel } from "../lib/alert-label";
import { AlertSheet } from "./AlertSheet";
import { useLingering } from "../lib/motion";

export function AlertChip({
  alerts,
  lineFilter,
}: {
  alerts: ServiceAlert[];
  lineFilter?: string[];
}) {
  const [open, setOpen] = useState(false);
  const sheet = useLingering(open || null);

  const filtered = alertsForLines(alerts, lineFilter);
  if (!filtered.length) return null;

  const label = alertPillLabel(filtered);
  const routeHint = lineFilter?.[0];

  return (
    <>
      <button
        type="button"
        class="alert-chip"
        onClick={() => setOpen(true)}
        aria-label={`${label}. Show service alert details.`}
      >
        <span class="alert-chip__icon" aria-hidden="true">
          !
        </span>
        <span class="alert-chip__text">{label}</span>
      </button>
      {sheet.shown ? (
        <AlertSheet
          alerts={filtered}
          route={routeHint}
          closing={sheet.closing}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
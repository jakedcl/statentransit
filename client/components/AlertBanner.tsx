import { useState } from "preact/hooks";
import type { ServiceAlert } from "../lib/types";
import { alertPillLabel } from "../lib/alert-label";
import { AlertSheet } from "./AlertSheet";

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

  const filtered = lineFilter?.length
    ? alerts.filter((a) =>
        a.affectedLineRefs.some((ref) =>
          lineFilter.some(
            (line) =>
              ref.toUpperCase() === line.toUpperCase() ||
              ref.endsWith(`_${line}`) ||
              ref.includes(`_${line}`),
          ),
        ),
      )
    : alerts;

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
            <p key={a.situationId}>{a.summary}</p>
          ))}
        </div>
      ) : null}
      {open && useSheet ? (
        <AlertSheet
          alerts={filtered}
          route={routeHint}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </div>
  );
}
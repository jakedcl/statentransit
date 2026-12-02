import { useState } from "preact/hooks";
import type { ServiceAlert } from "../lib/types";
import { alertPillLabel } from "../lib/alert-label";
import { AlertSheet } from "./AlertSheet";

export function AlertChip({
  alerts,
  lineFilter,
}: {
  alerts: ServiceAlert[];
  lineFilter?: string[];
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
      {open ? (
        <AlertSheet
          alerts={filtered}
          route={routeHint}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
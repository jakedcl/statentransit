import { useEffect, useMemo } from "preact/hooks";
import { Link } from "wouter";
import { dedupeAlertsBySummary, formatAlertSummaryForDisplay } from "../lib/alert-display";
import type { ServiceAlert } from "../lib/types";

export function AlertSheet({
  alerts,
  route,
  closing,
  onClose,
}: {
  alerts: ServiceAlert[];
  route?: string;
  /** On its way out (see `useLingering`). */
  closing?: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const shown = useMemo(() => dedupeAlertsBySummary(alerts), [alerts]);

  return (
    <div
      class="alert-sheet-backdrop"
      data-closing={closing ? "" : undefined}
      inert={closing}
      role="presentation"
      onClick={onClose}
    >
      <div
        class="alert-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Service alert"
        onClick={(e) => e.stopPropagation()}
      >
        <header class="alert-sheet-head">
          <h3 class="alert-sheet-title">Service alert</h3>
          <button
            type="button"
            class="alert-sheet-close"
            onClick={onClose}
            aria-label="Close"
          >
            ×
          </button>
        </header>
        <div class="alert-sheet-body">
          {shown.map((a) => (
            <article key={a.situationId} class="alert-sheet-item">
              <p class="alert-sheet-item__text">
                {formatAlertSummaryForDisplay(a.summary)}
              </p>
            </article>
          ))}
        </div>
        {route ? (
          <Link href={`/route/${route}`} class="alert-sheet-link" onClick={onClose}>
            Open {route} page
          </Link>
        ) : null}
      </div>
    </div>
  );
}
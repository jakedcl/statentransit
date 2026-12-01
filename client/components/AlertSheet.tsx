import { useEffect } from "preact/hooks";
import { Link } from "wouter";
import type { ServiceAlert } from "../lib/types";

export function AlertSheet({
  alerts,
  route,
  onClose,
}: {
  alerts: ServiceAlert[];
  route?: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      class="alert-sheet-backdrop"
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
          {alerts.map((a) => (
            <p key={a.situationId} class="alert-sheet-line">
              {a.summary}
            </p>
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
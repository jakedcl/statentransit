import { useState } from "preact/hooks";
import type { ServiceAlert } from "../lib/types";

export function AlertBanner({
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

  const primary = filtered[0];
  const extra = filtered.length - 1;

  return (
    <div class="alert-banner" role="status">
      <button
        type="button"
        class="alert-banner-btn"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span class="alert-banner-icon" aria-hidden="true">
          !
        </span>
        <span class="alert-banner-text">
          {shortSummary(primary.summary)}
          {extra > 0 ? ` (+${extra} more)` : ""}
        </span>
      </button>
      {open ? (
        <div class="alert-banner-detail">
          {filtered.map((a) => (
            <p key={a.situationId}>{a.summary}</p>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function shortSummary(text: string): string {
  const t = text.replace(/;.*$/, "").trim();
  return t.length > 72 ? `${t.slice(0, 69)}…` : t;
}
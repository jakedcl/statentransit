import { useState } from "preact/hooks";
import { Link } from "wouter";
import type { ServiceAlert } from "../lib/types";

export function ShortcutAlertPill({
  route,
  alerts,
}: {
  route: string;
  alerts: ServiceAlert[];
}) {
  const [open, setOpen] = useState(false);
  const summary = alerts[0]?.summary ?? "Service alert";
  const short =
    summary.length > 64 ? `${summary.slice(0, 61)}…` : summary;

  return (
    <div class="shortcut-alert">
      <button
        type="button"
        class="shortcut-alert-btn"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span class="shortcut-alert-icon" aria-hidden="true">
          !
        </span>
        {short}
      </button>
      {open ? (
        <div class="shortcut-alert-detail">
          {alerts.map((a) => (
            <p key={a.situationId}>{a.summary}</p>
          ))}
          <Link href={`/route/${route}`} class="shortcut-alert-more">
            On route page →
          </Link>
        </div>
      ) : null}
    </div>
  );
}
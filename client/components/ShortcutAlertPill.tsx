import { useState } from "preact/hooks";
import type { ServiceAlert } from "../lib/types";
import { alertPillLabel } from "../lib/alert-label";
import { AlertSheet } from "./AlertSheet";

export function ShortcutAlertPill({
  route,
  alerts,
}: {
  route: string;
  alerts: ServiceAlert[];
}) {
  const [open, setOpen] = useState(false);
  const label = alertPillLabel(alerts);

  return (
    <>
      <button
        type="button"
        class="alert-pill shortcut-alert-pill"
        onClick={() => setOpen(true)}
        aria-label={`${label}. Show service alert details.`}
      >
        <span class="alert-pill-icon" aria-hidden="true">
          !
        </span>
        <span class="alert-pill-text">{label}</span>
      </button>
      {open ? (
        <AlertSheet
          alerts={alerts}
          route={route}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
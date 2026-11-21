import type { ServiceAlert } from "../lib/types";

export function AlertList({
  alerts,
  lineFilter,
}: {
  alerts: ServiceAlert[];
  lineFilter?: string[];
}) {
  const filtered = lineFilter?.length
    ? alerts.filter((a) =>
        a.affectedLineRefs.some((ref) =>
          lineFilter.some(
            (line) => ref.endsWith(`_${line}`) || ref.includes(line),
          ),
        ),
      )
    : alerts;

  if (!filtered.length) return null;

  return (
    <div class="alert-list">
      {filtered.map((alert) => (
        <div key={alert.situationId} class="alert">
          {alert.summary}
        </div>
      ))}
    </div>
  );
}
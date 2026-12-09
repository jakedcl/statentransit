// TEMPORARY STUB (P1 package 2). Package 1 owns the real SaveStopButton + lib/saved-stops.ts;
// the integration merge should keep package 1's version and drop this file.
import { useState } from "preact/hooks";

const KEY = "statentransit.savedStops";

function readSaved(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function SaveStopButton({ stopId, name }: { stopId: string; name: string }) {
  const [saved, setSaved] = useState(() => readSaved().includes(stopId));
  const toggle = () => {
    const rest = readSaved().filter((id) => id !== stopId);
    const next = saved ? rest : [...rest, stopId];
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable */
    }
    setSaved(!saved);
  };
  return (
    <button
      type="button"
      class="icon-btn save-stop-btn"
      aria-pressed={saved}
      aria-label={saved ? `Remove ${name} from saved stops` : `Save ${name}`}
      onClick={toggle}
    >
      <svg width={22} height={22} viewBox="0 0 24 24" aria-hidden="true"
        fill={saved ? "currentColor" : "none"} stroke="currentColor" stroke-width={2}
        stroke-linejoin="round">
        <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z" />
      </svg>
    </button>
  );
}

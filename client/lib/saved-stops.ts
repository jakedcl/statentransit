import { useEffect, useState } from "preact/hooks";

export const SAVED_STOPS_KEY = "st.savedStops";
export const MAX_SAVED_STOPS = 20;

export type SavedStop = { stopId: string; name: string };

/** Parse stored JSON into a clean list (drops bad rows and duplicates, caps at the max). */
export function parseSavedStops(raw: string | null): SavedStop[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const seen = new Set<string>();
  const out: SavedStop[] = [];
  for (const row of data) {
    if (!row || typeof row !== "object") continue;
    const { stopId, name } = row as Record<string, unknown>;
    if (typeof stopId !== "string" || !stopId || seen.has(stopId)) continue;
    seen.add(stopId);
    out.push({ stopId, name: typeof name === "string" && name ? name : stopId });
    if (out.length >= MAX_SAVED_STOPS) break;
  }
  return out;
}

export function isStopSaved(list: SavedStop[], stopId: string): boolean {
  return list.some((s) => s.stopId === stopId);
}

/** Newest first. Re-saving a stop moves it to the front. Oldest drops past the max. */
export function addSavedStop(list: SavedStop[], stop: SavedStop): SavedStop[] {
  const rest = list.filter((s) => s.stopId !== stop.stopId);
  return [{ stopId: stop.stopId, name: stop.name }, ...rest].slice(0, MAX_SAVED_STOPS);
}

export function removeSavedStop(list: SavedStop[], stopId: string): SavedStop[] {
  return list.filter((s) => s.stopId !== stopId);
}

export function toggleSavedStop(list: SavedStop[], stop: SavedStop): SavedStop[] {
  return isStopSaved(list, stop.stopId)
    ? removeSavedStop(list, stop.stopId)
    : addSavedStop(list, stop);
}

export function readSavedStops(): SavedStop[] {
  try {
    return parseSavedStops(localStorage.getItem(SAVED_STOPS_KEY));
  } catch {
    return [];
  }
}

const listeners = new Set<() => void>();

function writeSavedStops(list: SavedStop[]) {
  try {
    localStorage.setItem(SAVED_STOPS_KEY, JSON.stringify(list));
  } catch {
    /* storage full or blocked: the in-memory update below still happens */
  }
  for (const fn of listeners) fn();
}

export function saveStop(stop: SavedStop) {
  writeSavedStops(addSavedStop(readSavedStops(), stop));
}

export function unsaveStop(stopId: string) {
  writeSavedStops(removeSavedStop(readSavedStops(), stopId));
}

export function toggleStop(stop: SavedStop) {
  writeSavedStops(toggleSavedStop(readSavedStops(), stop));
}

/** Subscribe to changes made here or in another tab. Returns an unsubscribe function. */
export function subscribeSavedStops(fn: () => void): () => void {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === SAVED_STOPS_KEY) fn();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

/** Saved stops, newest first, kept in sync across components and tabs. */
export function useSavedStops(): {
  saved: SavedStop[];
  isSaved: (stopId: string) => boolean;
  toggle: (stop: SavedStop) => void;
  remove: (stopId: string) => void;
} {
  const [saved, setSaved] = useState<SavedStop[]>(readSavedStops);
  useEffect(() => {
    const sync = () => setSaved(readSavedStops());
    sync();
    return subscribeSavedStops(sync);
  }, []);
  return {
    saved,
    isSaved: (stopId) => isStopSaved(saved, stopId),
    toggle: toggleStop,
    remove: unsaveStop,
  };
}

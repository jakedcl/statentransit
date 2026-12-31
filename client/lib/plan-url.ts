import { isInSimServiceArea } from "@config/sim-service-area";
import { parseNyInput } from "./schedule-clock";

/** Longest place label kept in a shared plan link. */
export const PLAN_LABEL_MAX = 80;

const AT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export type PlanUrlPlace =
  | { kind: "me" }
  | { kind: "point"; lat: number; lon: number; label: string };

export type PlanUrlState = {
  from: PlanUrlPlace | null;
  to: PlanUrlPlace | null;
  trip: string | null;
  /** New York local time, `YYYY-MM-DDTHH:MM`. */
  at: string | null;
  /** `/plan?to=1` focuses the destination field. */
  focusTo: boolean;
};

const EMPTY: PlanUrlState = { from: null, to: null, trip: null, at: null, focusTo: false };

function capLabel(label: string): string {
  return label.trim().slice(0, PLAN_LABEL_MAX);
}

function parsePlace(raw: string | null, allowMe: boolean): PlanUrlPlace | null {
  if (!raw) return null;
  if (allowMe && raw === "me") return { kind: "me" };
  const first = raw.indexOf(",");
  if (first < 0) return null;
  const second = raw.indexOf(",", first + 1);
  const latText = raw.slice(0, first);
  const lonText = second < 0 ? raw.slice(first + 1) : raw.slice(first + 1, second);
  const lat = Number(latText);
  const lon = Number(lonText);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (!isInSimServiceArea(lat, lon)) return null;
  const label = capLabel(second < 0 ? "" : raw.slice(second + 1)) || "Picked spot";
  return { kind: "point", lat, lon, label };
}

function formatPlace(place: PlanUrlPlace): string {
  if (place.kind === "me") return "me";
  return `${place.lat},${place.lon},${capLabel(place.label)}`;
}

function parseAt(raw: string | null): string | null {
  if (!raw || !AT_PATTERN.test(raw) || !parseNyInput(raw)) return null;
  return raw;
}

/** Read a plan query. Bad places, empty trips, and bad times are dropped. */
export function parsePlanSearch(search: string): PlanUrlState {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const toRaw = params.get("to");
  const focusTo = toRaw === "1";
  const tripRaw = params.get("trip");
  const trip = tripRaw && tripRaw.trim() ? tripRaw : null;
  return {
    from: parsePlace(params.get("from"), true),
    to: focusTo ? null : parsePlace(toRaw, false),
    trip,
    at: parseAt(params.get("at")),
    focusTo,
  };
}

/** Query string without a leading `?`. Trip ids are encoded so `+` stays a plus. */
export function formatPlanSearch(state: PlanUrlState): string {
  const params = new URLSearchParams();
  if (state.from) params.set("from", formatPlace(state.from));
  if (state.focusTo && !state.to) params.set("to", "1");
  else if (state.to && state.to.kind === "point") params.set("to", formatPlace(state.to));
  if (state.trip) params.set("trip", state.trip);
  if (state.at) params.set("at", state.at);
  return params.toString();
}

export function planPath(state: PlanUrlState): string {
  const search = formatPlanSearch(state);
  return search ? `/plan?${search}` : "/plan";
}

/**
 * Replace the plan URL and keep the current history entry.
 * wouter's replace writes `null` state, which drops the visit id Back uses
 * for the sheet, scroll, and camera.
 */
export function replacePlanUrl(state: PlanUrlState): void {
  const next = planPath(state);
  const current = `${window.location.pathname}${window.location.search}`;
  if (current === next) return;
  window.history.replaceState(window.history.state, "", next);
}

export function emptyPlanUrl(): PlanUrlState {
  return { ...EMPTY };
}

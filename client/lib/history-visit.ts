/** History visit ids so Back can restore sheet, scroll, and camera. */
let nextVisit = 0;
let activeVisit = 0;
let activeReturning = false;
const assignedVisits = new Set<number>();

export function claimHistoryVisit(): { visit: number; returning: boolean } {
  const state = (window.history.state ?? {}) as { visit?: number };
  if (state.visit !== undefined && state.visit === activeVisit) {
    return { visit: activeVisit, returning: activeReturning };
  }
  if (state.visit !== undefined && assignedVisits.has(state.visit)) {
    activeVisit = state.visit;
    activeReturning = true;
    return { visit: activeVisit, returning: true };
  }
  const visit = ++nextVisit;
  activeVisit = visit;
  activeReturning = false;
  assignedVisits.add(visit);
  window.history.replaceState({ ...state, visit }, "");
  return { visit, returning: false };
}

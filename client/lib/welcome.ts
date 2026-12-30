import { parseRouteFavorites, ROUTE_FAVORITES_KEY } from "./favorites";
import { parseSavedStops, SAVED_STOPS_KEY } from "./saved-stops";

export const WELCOME_SEEN_KEY = "st.welcomeSeen";
export const PENDING_WELCOME_GPS_KEY = "st.pendingWelcomeGps";

export function readWelcomeSeen(): boolean {
  try {
    return localStorage.getItem(WELCOME_SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function markWelcomeSeen(): void {
  try {
    localStorage.setItem(WELCOME_SEEN_KEY, "1");
  } catch {
    /* storage blocked */
  }
}

function hasSavedStops(): boolean {
  try {
    return parseSavedStops(localStorage.getItem(SAVED_STOPS_KEY)).length > 0;
  } catch {
    return false;
  }
}

function hasRouteFavorites(): boolean {
  try {
    return parseRouteFavorites(localStorage.getItem(ROUTE_FAVORITES_KEY)).length > 0;
  } catch {
    return false;
  }
}

/** Anyone with prior app data or who already passed the welcome screen. */
export function isReturningAppUser(): boolean {
  if (readWelcomeSeen()) return true;
  if (hasSavedStops()) return true;
  if (hasRouteFavorites()) return true;
  return false;
}

export function setPendingWelcomeGps(): void {
  try {
    sessionStorage.setItem(PENDING_WELCOME_GPS_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function consumePendingWelcomeGps(): boolean {
  try {
    if (sessionStorage.getItem(PENDING_WELCOME_GPS_KEY) !== "1") return false;
    sessionStorage.removeItem(PENDING_WELCOME_GPS_KEY);
    return true;
  } catch {
    return false;
  }
}
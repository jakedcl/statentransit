import {
  defaultMapAgencyToggles,
  type MapAgencyToggles,
} from "@config/agencies";

const SHOW_FERRY_KEY = "statentransit.showFerry";
const SHOW_NYC_FERRY_KEY = "statentransit.showNycFerry";

function readFlag(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === "1") return true;
    if (raw === "0") return false;
  } catch {
    /* ignore */
  }
  return fallback;
}

function writeFlag(key: string, value: boolean) {
  try {
    localStorage.setItem(key, value ? "1" : "0");
  } catch {
    /* ignore */
  }
}

/** Ferry map toggles persist across visits. Other Choose lines switches stay session-only. */
export function readStoredMapAgencyToggles(): MapAgencyToggles {
  const defaults = defaultMapAgencyToggles();
  if (typeof localStorage === "undefined") return defaults;
  return {
    showFerry: readFlag(SHOW_FERRY_KEY, defaults.showFerry),
    showNycFerry: readFlag(SHOW_NYC_FERRY_KEY, defaults.showNycFerry),
  };
}

export function persistMapAgencyToggle(
  key: keyof MapAgencyToggles,
  value: boolean,
): void {
  writeFlag(key === "showFerry" ? SHOW_FERRY_KEY : SHOW_NYC_FERRY_KEY, value);
}

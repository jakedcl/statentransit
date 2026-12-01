import {
  COMMUTE_DIRECTION_STORAGE_KEY,
  defaultCommuteDirection,
  type CommuteDirection,
} from "@config/favorites";
import {
  commuteDirectionForLocation,
  directionToggleMismatch,
} from "@config/direction-location";
import { useCallback, useMemo, useState } from "preact/hooks";
import { readUserLocation } from "../lib/user-location";

const MANUAL_DIRECTION_SESSION_KEY = "statentransit.directionManualOverride";

function readStoredDirection(): CommuteDirection {
  try {
    const raw = localStorage.getItem(COMMUTE_DIRECTION_STORAGE_KEY);
    if (raw === "to_city" || raw === "from_city") return raw;
  } catch {
    /* storage unavailable */
  }
  return defaultCommuteDirection();
}

function isManualDirectionOverride(): boolean {
  try {
    return sessionStorage.getItem(MANUAL_DIRECTION_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

function setManualDirectionOverride(): void {
  try {
    sessionStorage.setItem(MANUAL_DIRECTION_SESSION_KEY, "1");
  } catch {
    /* ignore */
  }
}

function resolveInitialDirection(): CommuteDirection {
  if (isManualDirectionOverride()) return readStoredDirection();
  const loc = readUserLocation();
  if (loc) return commuteDirectionForLocation(loc.lat, loc.lon);
  return readStoredDirection();
}

function persistDirection(next: CommuteDirection) {
  try {
    localStorage.setItem(COMMUTE_DIRECTION_STORAGE_KEY, next);
  } catch {
    /* ignore */
  }
}

export function useCommuteDirection() {
  const [direction, setDirectionState] =
    useState<CommuteDirection>(resolveInitialDirection);

  const applyDirectionFromStoredLocation = useCallback(() => {
    if (isManualDirectionOverride()) return;
    const loc = readUserLocation();
    if (!loc) return;
    const next = commuteDirectionForLocation(loc.lat, loc.lon);
    setDirectionState(next);
    persistDirection(next);
  }, []);

  const setDirection = useCallback((next: CommuteDirection) => {
    setManualDirectionOverride();
    setDirectionState(next);
    persistDirection(next);
  }, []);

  const setDirectionFromLocation = useCallback(
    (lat: number, lon: number) => {
      if (isManualDirectionOverride()) return;
      const next = commuteDirectionForLocation(lat, lon);
      setDirectionState(next);
      persistDirection(next);
    },
    [],
  );

  const directionMismatch = useMemo(() => {
    const loc = readUserLocation();
    if (!loc) return null;
    return directionToggleMismatch(direction, loc.lat, loc.lon);
  }, [direction]);

  return {
    direction,
    setDirection,
    applyDirectionFromStoredLocation,
    setDirectionFromLocation,
    directionMismatch,
  };
}
import {
  COMMUTE_DIRECTION_STORAGE_KEY,
  defaultCommuteDirection,
  type CommuteDirection,
} from "@config/favorites";
import { useCallback, useState } from "preact/hooks";

function readStoredDirection(): CommuteDirection {
  try {
    const raw = localStorage.getItem(COMMUTE_DIRECTION_STORAGE_KEY);
    if (raw === "to_city" || raw === "from_city") return raw;
  } catch {
    /* storage unavailable */
  }
  return defaultCommuteDirection();
}

export function useCommuteDirection() {
  const [direction, setDirectionState] =
    useState<CommuteDirection>(readStoredDirection);

  const setDirection = useCallback((next: CommuteDirection) => {
    setDirectionState(next);
    try {
      localStorage.setItem(COMMUTE_DIRECTION_STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
  }, []);

  return { direction, setDirection };
}
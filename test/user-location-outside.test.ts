import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  readUserLocation,
  saveCustomUserLocation,
  saveGpsUserLocation,
  saveHubUserLocation,
  storedLocationForTripPlannerLocate,
  storedLocationPrefillsTripStart,
  storedOutsideServiceArea,
} from "../client/lib/user-location";

function mockLocalStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
  });
}

describe("stored outsideServiceArea", () => {
  beforeEach(() => {
    mockLocalStorage();
  });

  it("persists on hub save and clears on GPS", () => {
    saveHubUserLocation(40.712, -74.008, { outsideServiceArea: true });
    expect(storedOutsideServiceArea(readUserLocation())).toBe(true);
    saveGpsUserLocation(40.61, -74.13);
    expect(storedOutsideServiceArea(readUserLocation())).toBe(false);
  });

  it("skips trip planner prefill for explore fallbacks", () => {
    saveHubUserLocation(40.712, -74.008, { outsideServiceArea: true });
    expect(storedLocationPrefillsTripStart(readUserLocation())).toBe(false);
    saveHubUserLocation(40.712, -74.008);
    expect(storedLocationPrefillsTripStart(readUserLocation())).toBe(false);
    saveCustomUserLocation(40.61, -74.13, "Home");
    expect(storedLocationPrefillsTripStart(readUserLocation())).toBe(true);
    saveGpsUserLocation(40.61, -74.13);
    expect(storedLocationPrefillsTripStart(readUserLocation())).toBe(false);
    expect(storedLocationForTripPlannerLocate(readUserLocation())).not.toBeNull();
    saveHubUserLocation(40.712, -74.008, { outsideServiceArea: true });
    expect(storedLocationForTripPlannerLocate(readUserLocation())).toBeNull();
  });
});
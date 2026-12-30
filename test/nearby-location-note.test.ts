import { beforeEach, describe, expect, it, vi } from "vitest";
import { DOWNTOWN_HUB_NEAR_STOP } from "../client/lib/downtown-hub";
import {
  CUSTOM_LOCATION_LABEL,
  nearestNearbyStopDisplayName,
  nearbyLocationHeaderAriaLabel,
  nearbyLocationHeaderLabel,
  nearbyLocationNoteNearPlace,
  nearbyLocationNoteSubline,
  nearbyLocationNoteTitle,
  OUT_OF_SIM_SERVICE_AREA_HEADLINE,
  outOfAreaFallbackSubline,
} from "../client/lib/nearby-location-note";
import type { NearbySimStop } from "../client/lib/types";
import { saveCustomUserLocation } from "../client/lib/user-location";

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

function stop(id: string, name: string, distanceMeters: number): NearbySimStop {
  return {
    stopId: id,
    name,
    lat: 40.7,
    lon: -74,
    walkMinutes: 3,
    distanceMeters,
    directionLabel: "To Manhattan",
  };
}

describe("nearby location note copy", () => {
  beforeEach(() => {
    mockLocalStorage();
  });

  it("hub title and subline", () => {
    expect(nearbyLocationNoteTitle(true)).toBe("Downtown Manhattan");
    expect(nearbyLocationNoteSubline(true, "to_manhattan", "to_city")).toBe(
      "To Staten Island · soonest first",
    );
    expect(nearbyLocationNoteNearPlace(true, [])).toBe(DOWNTOWN_HUB_NEAR_STOP);
  });

  it("custom title uses stored label or default", () => {
    saveCustomUserLocation(40.7, -74, "Test pin");
    expect(nearbyLocationNoteTitle(false)).toBe("Test pin");
    saveCustomUserLocation(40.7, -74);
    expect(nearbyLocationNoteTitle(false)).toBe(CUSTOM_LOCATION_LABEL);
  });

  it("nearest stop name picks closest by distance", () => {
    const stops = [stop("a", "Far stop", 500), stop("b", "Near stop", 50)];
    expect(nearestNearbyStopDisplayName(stops)).toBe("Near Stop");
    expect(nearbyLocationNoteNearPlace(false, stops)).toBe("Near Stop");
  });

  it("out-of-area fallback copy", () => {
    expect(OUT_OF_SIM_SERVICE_AREA_HEADLINE).toContain("outside the area these buses serve");
    expect(outOfAreaFallbackSubline(true)).toBe("Showing Downtown Manhattan");
    expect(outOfAreaFallbackSubline(false)).toBe("Showing Staten Island");
  });

  it("custom subline respects travel filter then commute", () => {
    expect(nearbyLocationNoteSubline(false, "to_staten_island", null)).toBe("To Staten Island");
    expect(nearbyLocationNoteSubline(false, "all", "to_city")).toBe("To Manhattan");
    expect(nearbyLocationNoteSubline(false, "all", null)).toBe("Nearby SIM stops");
  });

  it("header label omits direction and prefers nearest stop", () => {
    const stops = [stop("a", "5 Av/W 40 St", 50)];
    expect(nearbyLocationHeaderLabel(false, stops)).toBe("Near 5 Av / W 40 St");
    expect(nearbyLocationHeaderLabel(true, stops)).toBe("Downtown Manhattan");
    expect(nearbyLocationHeaderAriaLabel("Near 5 Av / W 40 St")).toBe(
      "Location: Near 5 Av / W 40 St. Change location",
    );
    saveCustomUserLocation(40.7, -74, "Test pin");
    expect(nearbyLocationHeaderLabel(false, [])).toBe("Test pin");
  });
});

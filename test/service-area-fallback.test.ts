import { beforeEach, describe, expect, it, vi } from "vitest";
import { DOWNTOWN_HUB } from "../config/downtown-hub.data";
import {
  applyOutOfAreaGpsFallback,
  applyStatenIslandExploreLocation,
  STATEN_ISLAND_EXPLORE_POINT,
} from "../client/lib/service-area-fallback";
import { saveHubUserLocation } from "../client/lib/user-location";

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
  return store;
}

describe("service area fallback", () => {
  beforeEach(() => {
    mockLocalStorage();
  });

  it("applyOutOfAreaGpsFallback sets Downtown hub and flags scene", () => {
    const patches: Record<string, unknown>[] = [];
    applyOutOfAreaGpsFallback((patch) => patches.push(patch));
    const merged = Object.assign({}, ...patches);
    expect(merged).toMatchObject({
      userLocation: { lat: DOWNTOWN_HUB.lat, lon: DOWNTOWN_HUB.lon },
      userLocationAtHub: true,
      gpsOutsideServiceArea: true,
      deviceGps: null,
    });
    const stored = JSON.parse(
      localStorage.getItem("statentransit.userLocation") ?? "{}",
    ) as { source?: string };
    expect(stored.source).toBe("hub");
    expect(stored.outsideServiceArea).toBe(true);
  });

  it("applyStatenIslandExploreLocation keeps outside explanation", () => {
    saveHubUserLocation(DOWNTOWN_HUB.lat, DOWNTOWN_HUB.lon, { outsideServiceArea: true });
    const patches: Record<string, unknown>[] = [];
    applyStatenIslandExploreLocation((patch) => patches.push(patch));
    expect(patches[0]).toMatchObject({
      userLocation: STATEN_ISLAND_EXPLORE_POINT,
      userLocationAtHub: false,
      gpsOutsideServiceArea: true,
    });
  });
});
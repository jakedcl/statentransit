import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearRecentPlaces,
  parseRecentPlaces,
  readRecentPlaces,
  rememberRecentPlace,
  RECENT_PLACES_KEY,
} from "../client/lib/recent-places";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("recent places", () => {
  it("keeps the newest place and drops one within 25 m", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    });
    rememberRecentPlace({ label: "Union Square, Manhattan", lat: 40.73607, lon: -73.99019 });
    rememberRecentPlace({ label: "Union Square again", lat: 40.73608, lon: -73.99019 });
    const list = readRecentPlaces();
    expect(list).toHaveLength(1);
    expect(list[0]?.label).toBe("Union Square again");
    clearRecentPlaces();
    expect(store.has(RECENT_PLACES_KEY)).toBe(false);
  });

  it("returns an empty list when storage is blocked or the JSON is bad", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    });
    expect(readRecentPlaces()).toEqual([]);
    expect(() => rememberRecentPlace({ label: "Penn Station, Manhattan", lat: 40.75, lon: -73.99 })).not.toThrow();
    expect(parseRecentPlaces("{")).toEqual([]);
    expect(parseRecentPlaces(JSON.stringify([{ label: "Nope" }]))).toEqual([]);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  isCustomUserLocation,
  readUserLocation,
  saveCustomUserLocation,
  saveGpsUserLocation,
  clearStoredUserLocation,
} from "../client/lib/user-location.ts";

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

describe("user location storage", () => {
  beforeEach(() => {
    mockLocalStorage();
  });

  it("marks custom locations", () => {
    saveCustomUserLocation(40.61, -74.13, "Near home");
    const row = readUserLocation();
    expect(row?.source).toBe("custom");
    expect(row?.label).toBe("Near home");
    expect(isCustomUserLocation(row)).toBe(true);
  });

  it("overwrites custom with GPS on reset", () => {
    saveCustomUserLocation(40.61, -74.13);
    saveGpsUserLocation(40.62, -74.14);
    const row = readUserLocation();
    expect(row?.source).toBe("gps");
    expect(isCustomUserLocation(row)).toBe(false);
  });

  it("clears stored location", () => {
    saveGpsUserLocation(40.61, -74.13);
    clearStoredUserLocation();
    expect(readUserLocation()).toBeNull();
  });
});
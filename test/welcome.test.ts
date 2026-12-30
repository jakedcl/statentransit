import { describe, expect, it } from "vitest";
import {
  isReturningAppUser,
  markWelcomeSeen,
  readWelcomeSeen,
  WELCOME_SEEN_KEY,
} from "../client/lib/welcome";
import { SAVED_STOPS_KEY } from "../client/lib/saved-stops";
import { ROUTE_FAVORITES_KEY } from "../client/lib/favorites";

describe("welcome first-visit", () => {
  it("treats empty storage as a new visitor", () => {
    const store: Record<string, string> = {};
    const get = (key: string) => store[key] ?? null;
    const set = (key: string, value: string) => {
      store[key] = value;
    };
    const ls = {
      getItem: get,
      setItem: set,
      removeItem: (key: string) => {
        delete store[key];
      },
    } as Storage;
    const g = globalThis as typeof globalThis & { localStorage?: Storage };
    const prev = g.localStorage;
    g.localStorage = ls;
    try {
      expect(isReturningAppUser()).toBe(false);
      markWelcomeSeen();
      expect(readWelcomeSeen()).toBe(true);
      expect(isReturningAppUser()).toBe(true);
    } finally {
      g.localStorage = prev;
    }
  });

  it("counts saved stops and favorites as returning", () => {
    const store: Record<string, string> = {
      [SAVED_STOPS_KEY]: JSON.stringify([{ stopId: "1", name: "Test" }]),
    };
    const g = globalThis as typeof globalThis & { localStorage?: Storage };
    const prev = g.localStorage;
    g.localStorage = {
      getItem: (key) => store[key] ?? null,
      setItem: (key, value) => {
        store[key] = value;
      },
      removeItem: (key) => {
        delete store[key];
      },
    } as Storage;
    try {
      expect(isReturningAppUser()).toBe(true);
      delete store[SAVED_STOPS_KEY];
      store[ROUTE_FAVORITES_KEY] = JSON.stringify(["SIM8"]);
      expect(isReturningAppUser()).toBe(true);
      delete store[ROUTE_FAVORITES_KEY];
      store[WELCOME_SEEN_KEY] = "1";
      expect(isReturningAppUser()).toBe(true);
    } finally {
      g.localStorage = prev;
    }
  });
});
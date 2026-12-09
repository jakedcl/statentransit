import { describe, expect, it } from "vitest";
import {
  MAX_SAVED_STOPS,
  addSavedStop,
  isStopSaved,
  parseSavedStops,
  removeSavedStop,
  toggleSavedStop,
} from "../client/lib/saved-stops";

describe("saved stops", () => {
  it("parses stored JSON and drops bad rows and duplicates", () => {
    const raw = JSON.stringify([
      { stopId: "A", name: "Alpha" },
      { stopId: "A", name: "Dup" },
      { name: "no id" },
      null,
      { stopId: "B" },
    ]);
    expect(parseSavedStops(raw)).toEqual([
      { stopId: "A", name: "Alpha" },
      { stopId: "B", name: "B" },
    ]);
    expect(parseSavedStops("not json")).toEqual([]);
    expect(parseSavedStops('{"a":1}')).toEqual([]);
    expect(parseSavedStops(null)).toEqual([]);
  });

  it("adds newest first and moves a re-saved stop to the front", () => {
    let list = addSavedStop([], { stopId: "A", name: "Alpha" });
    list = addSavedStop(list, { stopId: "B", name: "Beta" });
    list = addSavedStop(list, { stopId: "A", name: "Alpha 2" });
    expect(list).toEqual([
      { stopId: "A", name: "Alpha 2" },
      { stopId: "B", name: "Beta" },
    ]);
  });

  it("caps the list and drops the oldest", () => {
    let list: ReturnType<typeof addSavedStop> = [];
    for (let i = 0; i < MAX_SAVED_STOPS + 5; i++) {
      list = addSavedStop(list, { stopId: `S${i}`, name: `Stop ${i}` });
    }
    expect(list).toHaveLength(MAX_SAVED_STOPS);
    expect(list[0].stopId).toBe(`S${MAX_SAVED_STOPS + 4}`);
    expect(isStopSaved(list, "S0")).toBe(false);
  });

  it("removes and toggles", () => {
    const one = [{ stopId: "A", name: "Alpha" }];
    expect(removeSavedStop(one, "A")).toEqual([]);
    expect(removeSavedStop(one, "Z")).toEqual(one);
    expect(toggleSavedStop(one, { stopId: "A", name: "Alpha" })).toEqual([]);
    expect(toggleSavedStop([], { stopId: "A", name: "Alpha" })).toEqual(one);
  });
});

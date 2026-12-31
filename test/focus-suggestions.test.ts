import { describe, expect, it } from "vitest";
import { focusSuggestions, walkHintText } from "../client/lib/focus-suggestions";
import { suggestionDisplayLabel } from "../client/lib/plan-labels";

const eltingville = { lat: 40.560594, lon: -74.171242 };

describe("focus suggestions", () => {
  it("lists recents, then saved stops, then landmarks, and skips the other field", () => {
    const rows = focusSuggestions({
      field: "end",
      query: "",
      other: eltingville,
      recents: [
        { label: "Eltingville Transit Center", lat: eltingville.lat, lon: eltingville.lon },
        { label: "Times Square, Manhattan", lat: 40.75701, lon: -73.98597 },
      ],
      saved: [
        { stopId: "202097", name: "Eltingville Transit Center", lat: 40.560594, lon: -74.171242 },
        { stopId: "401851", name: "W 42 St / 8 Av", lat: 40.757575, lon: -73.990464 },
      ],
    });
    const labels = rows.map(suggestionDisplayLabel);
    expect(labels[0]).toBe("Times Square, Manhattan");
    expect(labels).toContain("W 42 St / 8 Av");
    expect(labels).not.toContain("Eltingville Transit Center");
    expect(rows.length).toBeLessThanOrEqual(8);
    expect(rows.length).toBeGreaterThan(3);
  });

  it("filters the local list with one character and never crosses in the walk hint text", () => {
    const rows = focusSuggestions({
      field: "start",
      query: "p",
      other: null,
      recents: [],
      saved: [],
    });
    expect(rows.every((row) => suggestionDisplayLabel(row).toLowerCase().includes("p"))).toBe(true);
    expect(walkHintText(18)).toBe("You could walk it in about 18 min.");
  });
});

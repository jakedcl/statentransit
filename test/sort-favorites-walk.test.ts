import { describe, expect, it } from "vitest";
import { sortFavoritesByWalkDistance } from "../client/lib/user-location";

describe("sortFavoritesByWalkDistance", () => {
  it("orders stops by walk distance", () => {
    const favorites = [
      { stopId: "b", label: "B", subtitle: "" },
      { stopId: "a", label: "A", subtitle: "" },
    ];
    const sorted = sortFavoritesByWalkDistance(favorites, {
      a: { walkMinutes: 3, distanceMeters: 200 },
      b: { walkMinutes: 8, distanceMeters: 700 },
    });
    expect(sorted.map((s) => s.stopId)).toEqual(["a", "b"]);
  });
});
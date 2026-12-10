import { describe, expect, it } from "vitest";
import {
  addRouteFavorite,
  parseRouteFavorites,
  removeRouteFavorite,
  sortRoutesFavoritesFirst,
  toggleRouteFavorite,
} from "../client/lib/favorites";

describe("parseRouteFavorites", () => {
  it("drops invalid entries and dedupes", () => {
    expect(parseRouteFavorites(JSON.stringify(["SIM8", "SIM8", 3, "SIM1"]))).toEqual([
      "SIM8",
      "SIM1",
    ]);
  });
});

describe("toggleRouteFavorite", () => {
  it("adds newest first and removes on second toggle", () => {
    let list: string[] = [];
    list = toggleRouteFavorite(list, "SIM22");
    expect(list).toEqual(["SIM22"]);
    list = addRouteFavorite(list, "SIM8");
    expect(list).toEqual(["SIM8", "SIM22"]);
    list = removeRouteFavorite(list, "SIM8");
    expect(list).toEqual(["SIM22"]);
  });
});

describe("sortRoutesFavoritesFirst", () => {
  it("keeps relative order within each group", () => {
    const routes = ["SIM3C", "SIM8", "SIM1", "SIM22"] as const;
    const sorted = sortRoutesFavoritesFirst(routes, new Set(["SIM22", "SIM8"]));
    expect(sorted).toEqual(["SIM8", "SIM22", "SIM3C", "SIM1"]);
  });
});
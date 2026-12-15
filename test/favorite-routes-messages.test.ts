import { describe, expect, it } from "vitest";
import {
  FAVORITES_MODE_EMPTY_LINES,
  favoritesModeEmptyLinesDisplayParts,
} from "../config/favorite-routes-messages";

describe("favoritesModeEmptyLinesDisplayParts", () => {
  it("matches the shared empty-lines string", () => {
    const { lead, nowrap } = favoritesModeEmptyLinesDisplayParts();
    expect(`${lead}${nowrap}`).toBe(FAVORITES_MODE_EMPTY_LINES);
  });
});
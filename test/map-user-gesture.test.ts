import { describe, expect, it } from "vitest";
import { isUserInitiatedMapEvent } from "../client/lib/map-user-gesture.ts";

describe("isUserInitiatedMapEvent", () => {
  it("is false without an original DOM event", () => {
    expect(isUserInitiatedMapEvent({})).toBe(false);
    expect(isUserInitiatedMapEvent({ originalEvent: null })).toBe(false);
  });

  it("is true when MapLibre forwarded a user event", () => {
    expect(isUserInitiatedMapEvent({ originalEvent: new Event("pointerdown") })).toBe(
      true,
    );
  });
});
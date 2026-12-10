import { describe, expect, it } from "vitest";
import { INACTIVE_LINE_COLOR } from "../client/lib/route-line-colors";
import {
  routeDisplayContext,
  routeLineBaseColor,
  routeLineDisplayKind,
  routeVisibleForLiveBus,
} from "../client/lib/route-line-display";

describe("routeLineDisplayKind with favorites filter", () => {
  const active = new Set(["SIM8", "SIM22"]);

  it("greys non-favorites when favorites-only is on", () => {
    const ctx = routeDisplayContext(active, false, true, new Set(["SIM8"]));
    expect(routeLineDisplayKind("SIM34", ctx)).toBe("idle-grey");
    expect(routeLineDisplayKind("SIM8", ctx)).toBe("running");
  });

  it("uses idle-colored for filtered routes when inactive colors are on", () => {
    const ctx = routeDisplayContext(active, true, true, new Set(["SIM8"]));
    expect(routeLineDisplayKind("SIM34", ctx)).toBe("idle-colored");
  });

  it("still greys a favorite that is not running", () => {
    const ctx = routeDisplayContext(active, false, true, new Set(["SIM1"]));
    expect(routeLineDisplayKind("SIM1", ctx)).toBe("idle-grey");
  });

  it("composes favorites with inactive running state", () => {
    const ctx = routeDisplayContext(active, false, false, new Set(["SIM1"]));
    expect(routeLineDisplayKind("SIM8", ctx)).toBe("running");
    expect(routeLineDisplayKind("SIM34", ctx)).toBe("idle-grey");
  });

  it("resolved base color is grey for filtered routes", () => {
    const ctx = routeDisplayContext(active, false, true, new Set(["SIM8"]));
    expect(routeLineBaseColor("SIM34", ctx)).toBe(INACTIVE_LINE_COLOR);
  });
});

describe("routeVisibleForLiveBus", () => {
  it("hides buses on non-favorite routes when favorites filter is on", () => {
    const ctx = routeDisplayContext(new Set(["SIM8"]), false, true, new Set(["SIM8"]));
    expect(routeVisibleForLiveBus("SIM8", ctx)).toBe(true);
    expect(routeVisibleForLiveBus("SIM22", ctx)).toBe(false);
  });
});
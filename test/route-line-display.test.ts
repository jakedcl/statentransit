import { describe, expect, it } from "vitest";
import { INACTIVE_LINE_COLOR } from "../client/lib/route-line-colors";
import {
  mapRouteFocus,
  routeDisplayContext,
  routeLineBaseColor,
  routeLineDisplayKind,
  routeMutedByFavorites,
  stopMutedByFavorites,
} from "../client/lib/route-line-display";

describe("routeLineDisplayKind with favorites mode", () => {
  const active = new Set(["SIM8", "SIM22"]);

  it("greys non-favorites when favorites mode is on", () => {
    const ctx = routeDisplayContext(active, false, true, new Set(["SIM8"]));
    expect(routeLineDisplayKind("SIM34", ctx)).toBe("idle-grey");
    expect(routeLineDisplayKind("SIM8", ctx)).toBe("running");
  });

  it("always greys non-favorites even when inactive route colors are on", () => {
    const ctx = routeDisplayContext(active, true, true, new Set(["SIM8"]));
    expect(routeLineDisplayKind("SIM34", ctx)).toBe("idle-grey");
  });

  it("draws an idle favorite in its faded own color, not grey", () => {
    const ctx = routeDisplayContext(active, false, true, new Set(["SIM1"]));
    expect(routeLineDisplayKind("SIM1", ctx)).toBe("idle-colored");
    expect(routeLineBaseColor("SIM1", ctx)).not.toBe(INACTIVE_LINE_COLOR);
  });

  it("leaves activity alone when favorites mode is off", () => {
    const ctx = routeDisplayContext(active, false, false, new Set(["SIM1"]));
    expect(routeLineDisplayKind("SIM8", ctx)).toBe("running");
    expect(routeLineDisplayKind("SIM1", ctx)).toBe("idle-colored");
    expect(routeLineDisplayKind("SIM34", ctx)).toBe("idle-colored");
  });

  it("does nothing with no favorites saved", () => {
    const ctx = routeDisplayContext(active, false, true, new Set());
    expect(routeLineDisplayKind("SIM8", ctx)).toBe("running");
    expect(routeMutedByFavorites("SIM8", ctx)).toBe(false);
  });

  it("never greys the opened route", () => {
    const ctx = routeDisplayContext(active, false, true, new Set(["SIM8"]), "SIM22");
    expect(routeLineDisplayKind("SIM22", ctx)).toBe("emphasized");
    expect(routeLineDisplayKind("SIM34", ctx)).toBe("idle-grey");
  });
});

describe("mapRouteFocus: line filter and favorites mode together", () => {
  const active = new Set(["SIM1", "SIM3C", "SIM8"]);
  const favorites = new Set(["SIM1", "SIM8"]);

  it("manual picks override favorites and leave all other routes muted", () => {
    const ctx = routeDisplayContext(active, false, true, favorites);
    const filter = ["SIM1", "SIM3C"];
    expect(mapRouteFocus("SIM1", filter, ctx)).toBe("shown");
    expect(mapRouteFocus("SIM3C", filter, ctx)).toBe("shown");
    expect(mapRouteFocus("SIM8", filter, ctx)).toBe("muted");
    expect(mapRouteFocus("SIM34", filter, ctx)).toBe("muted");
  });

  it("favorites mode alone never hides", () => {
    const ctx = routeDisplayContext(active, false, true, favorites);
    expect(mapRouteFocus("SIM34", [], ctx)).toBe("muted");
    expect(mapRouteFocus("SIM8", [], ctx)).toBe("shown");
  });

  it("the opened route is never hidden or greyed", () => {
    const ctx = routeDisplayContext(active, false, true, favorites, "SIM34");
    expect(mapRouteFocus("SIM34", ["SIM1"], ctx)).toBe("shown");
  });
});

describe("stopMutedByFavorites", () => {
  const ctx = routeDisplayContext(null, false, true, new Set(["SIM8"]));

  it("mutes a stop only when no favorite boards there", () => {
    expect(stopMutedByFavorites(["SIM1", "SIM34"], ctx)).toBe(true);
    expect(stopMutedByFavorites(["SIM1", "SIM8"], ctx)).toBe(false);
  });

  it("is off when favorites mode is off", () => {
    const off = routeDisplayContext(null, false, false, new Set(["SIM8"]));
    expect(stopMutedByFavorites(["SIM1"], off)).toBe(false);
  });
});

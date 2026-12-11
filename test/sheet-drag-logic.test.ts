import { describe, expect, it } from "vitest";
import {
  dragIntentAfterThreshold,
  nearestSnap,
  rubberBandHeight,
  snapFromRelease,
} from "../client/shell/sheet-drag-logic";

const heights = { peek: 120, half: 400, full: 750 };

describe("rubberBandHeight", () => {
  it("resists below peek and above full", () => {
    expect(rubberBandHeight(100, 120, 750)).toBeLessThan(120);
    expect(rubberBandHeight(100, 120, 750)).toBeGreaterThan(100);
    expect(rubberBandHeight(800, 120, 750)).toBeGreaterThan(750);
    expect(rubberBandHeight(800, 120, 750)).toBeLessThan(800);
  });
});

describe("nearestSnap", () => {
  it("picks closest height", () => {
    expect(nearestSnap(130, heights)).toBe("peek");
    expect(nearestSnap(380, heights)).toBe("half");
    expect(nearestSnap(700, heights)).toBe("full");
  });
});

describe("snapFromRelease", () => {
  it("uses upward velocity to pick a higher snap", () => {
    expect(snapFromRelease(400, 0.8, heights)).toBe("full");
  });
});

describe("dragIntentAfterThreshold", () => {
  it("always sheets from handle/header", () => {
    expect(
      dragIntentAfterThreshold({
        snap: "full",
        scrollAtHalf: false,
        scrollTop: 200,
        scrollHeight: 1200,
        clientHeight: 400,
        fromHandleOrHeader: true,
        dy: 10,
      }),
    ).toBe("sheet");
  });

  it("scrolls when pulling down with content scrolled", () => {
    expect(
      dragIntentAfterThreshold({
        snap: "full",
        scrollAtHalf: false,
        scrollTop: 40,
        scrollHeight: 1200,
        clientHeight: 400,
        fromHandleOrHeader: false,
        dy: 12,
      }),
    ).toBe("scroll");
  });

  it("sheets when at scroll top and pulling down", () => {
    expect(
      dragIntentAfterThreshold({
        snap: "full",
        scrollAtHalf: false,
        scrollTop: 0,
        scrollHeight: 1200,
        clientHeight: 400,
        fromHandleOrHeader: false,
        dy: 12,
      }),
    ).toBe("sheet");
  });
});
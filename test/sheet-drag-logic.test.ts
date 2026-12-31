import { describe, expect, it } from "vitest";
import {
  dragIntentAfterThreshold,
  nearestSnap,
  pointerShouldYieldToNativeScroll,
  rubberBandHeight,
  SHEET_SCROLL_TOUCH_ACTION,
  snapFromRelease,
  touchDragPhaseAfterThreshold,
} from "../client/shell/sheet-drag-logic";

const heights = { peek: 120, half: 400, full: 750 };

describe("rubberBandHeight", () => {
  it("keeps even long pulls within reach", () => {
    expect(rubberBandHeight(-900, 120, 750)).toBeGreaterThan(72);
    expect(rubberBandHeight(1800, 120, 750)).toBeLessThan(798);
  });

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
  it("limits short fast flicks to one step but lets longer swipes cross halfway", () => {
    expect(snapFromRelease(175, 3, heights)).toBe("half");
    expect(snapFromRelease(690, -3, heights)).toBe("half");
    expect(snapFromRelease(430, 2, heights)).toBe("full");
    expect(snapFromRelease(380, -2, heights)).toBe("peek");
  });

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

describe("pointerShouldYieldToNativeScroll", () => {
  it("yields for in-content scroll gestures", () => {
    expect(
      pointerShouldYieldToNativeScroll({
        snap: "full",
        scrollAtHalf: false,
        scrollTop: 40,
        scrollHeight: 1200,
        clientHeight: 400,
        fromHandleOrHeader: false,
        dy: 12,
      }),
    ).toBe(true);
  });

  it("does not yield for sheet resize from handle or at scroll top", () => {
    expect(
      pointerShouldYieldToNativeScroll({
        snap: "full",
        scrollAtHalf: false,
        scrollTop: 0,
        scrollHeight: 1200,
        clientHeight: 400,
        fromHandleOrHeader: false,
        dy: 12,
      }),
    ).toBe(false);
    expect(
      pointerShouldYieldToNativeScroll({
        snap: "half",
        scrollAtHalf: false,
        scrollTop: 0,
        scrollHeight: 1200,
        clientHeight: 400,
        fromHandleOrHeader: true,
        dy: 12,
      }),
    ).toBe(false);
  });
});

describe("SHEET_SCROLL_TOUCH_ACTION", () => {
  it("allows vertical panning for native momentum scrolling", () => {
    expect(SHEET_SCROLL_TOUCH_ACTION).toBe("pan-y");
  });
});

describe("touchDragPhaseAfterThreshold", () => {
  const metrics = {
    snap: "full" as const,
    scrollAtHalf: false,
    scrollHeight: 1200,
    clientHeight: 400,
    scrollTop: 0,
  };

  it("yields when the gesture started below the top", () => {
    expect(
      touchDragPhaseAfterThreshold({
        startScrollTop: 48,
        dy: 30,
        ...metrics,
      }),
    ).toBe("yield");
  });

  it("expands from the body when a half-height list fits without scrolling", () => {
    expect(touchDragPhaseAfterThreshold({
      ...metrics, snap: "half", scrollAtHalf: true, scrollHeight: 400,
      startScrollTop: 0, dy: -30,
    })).toBe("drag");
  });

  it("yields for upward pull at scroll top", () => {
    expect(
      touchDragPhaseAfterThreshold({
        startScrollTop: 0,
        dy: -14,
        ...metrics,
      }),
    ).toBe("yield");
  });

  it("collapses on downward pull at scroll top", () => {
    expect(
      touchDragPhaseAfterThreshold({
        startScrollTop: 0,
        dy: 14,
        ...metrics,
      }),
    ).toBe("drag");
  });

  it("collapses half scrollable route sheet to peek", () => {
    expect(
      touchDragPhaseAfterThreshold({
        startScrollTop: 0,
        dy: 16,
        snap: "half",
        scrollAtHalf: true,
        scrollHeight: 1200,
        clientHeight: 400,
        scrollTop: 0,
      }),
    ).toBe("drag");
  });
});
it("lets an upward half-height drag scroll an opted-in list", () => {
  expect(dragIntentAfterThreshold({
    snap: "half", scrollAtHalf: true, scrollTop: 0, scrollHeight: 900,
    clientHeight: 320, fromHandleOrHeader: false, dy: -20,
  })).toBe("scroll");
});

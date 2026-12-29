import { describe, expect, it } from "vitest";
import { releaseVelocity } from "../client/shell/sheet-drag-logic";
import { springFrames } from "../client/shell/sheet-motion";

describe("springFrames", () => {
  it("starts where the finger let go and lands exactly on the snap", () => {
    const frames = springFrames(300, 700, 0);
    expect(frames[0]).toBe(300);
    expect(frames.at(-1)).toBe(700);
  });

  it("settles within half a second and barely overshoots", () => {
    const frames = springFrames(300, 700, 0);
    expect(frames.length).toBeLessThanOrEqual(30);
    expect(Math.max(...frames)).toBeLessThan(705);
  });

  it("carries the speed of the flick into the first frame", () => {
    // 2 px/ms is about 33 px per frame.
    const step = (v: number) => springFrames(300, 700, v)[1] - 300;
    expect(step(2) - step(0)).toBeGreaterThan(20);
  });
});

describe("releaseVelocity", () => {
  it("is positive when the finger moves up", () => {
    expect(releaseVelocity([{ t: 0, y: 500 }, { t: 50, y: 400 }], 50)).toBe(2);
  });

  it("is zero when the finger paused before letting go", () => {
    expect(releaseVelocity([{ t: 0, y: 500 }, { t: 50, y: 400 }], 400)).toBe(0);
  });
});

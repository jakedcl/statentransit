import { describe, expect, it } from "vitest";
import {
  leaveInMinutes,
  leaveNowLabel,
  tooFarToCatch,
  walkMinutesForDistance,
} from "../config/walking";

describe("walkMinutesForDistance", () => {
  it("uses ~1.3 m/s with buffer", () => {
    expect(walkMinutesForDistance(78)).toBe(2);
    expect(walkMinutesForDistance(400)).toBe(7);
  });
});

describe("leaveInMinutes", () => {
  it("subtracts walk time from bus arrival", () => {
    expect(leaveInMinutes(15, 4)).toBe(11);
    expect(leaveInMinutes(3, 4)).toBe(0);
  });

  it("returns null when bus time unknown", () => {
    expect(leaveInMinutes(null, 4)).toBeNull();
  });
});

describe("leaveNowLabel", () => {
  it("formats leave messaging", () => {
    expect(leaveNowLabel(0)).toBe("Leave now");
    expect(leaveNowLabel(5)).toBe("Leave in 5 min");
    expect(leaveNowLabel(null)).toBeNull();
  });
});
describe("tooFarToCatch", () => {
  it("flags a bus that arrives before you can walk there", () => {
    expect(tooFarToCatch(1, 15)).toBe(true);
    expect(tooFarToCatch(14, 15)).toBe(false);
    expect(tooFarToCatch(20, 15)).toBe(false);
    expect(tooFarToCatch(null, 15)).toBe(false);
  });
});

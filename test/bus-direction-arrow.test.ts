import { describe, expect, it } from "vitest";
import { compassFromMtaBearing } from "../client/lib/bus-route-bearing";
import { directionIdFromSign } from "../config/route-travel-semantic";

describe("directionIdFromSign", () => {
  it.each([
    ["MIDTOWN via CHURCH ST via 6 AV", 0],
    ["DOWNTOWN WORTH ST via CHURCH ST", 0],
    ["SOHO HOUSTON ST via CHURCH ST", 0],
    ["GREENWICH VILL via WEST ST via 6 AV", 0],
    ["ELTNGVLLE TRANS CTR  via HYLAN via RICH", 1],
    ["PT RCHMND via NARROWS RD N via WATCHOGUE", 1],
    ["", null],
    [null, null],
  ])("reads %s as %s", (sign, direction) => {
    expect(directionIdFromSign(sign)).toBe(direction);
  });
});

describe("compassFromMtaBearing", () => {
  it.each([[0, 90], [90, 0], [180, 270], [270, 180], [null, null]])(
    "turns MTA %s into compass %s",
    (mta, compass) => expect(compassFromMtaBearing(mta)).toBe(compass),
  );
});

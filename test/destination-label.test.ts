import { describe, expect, it } from "vitest";
import {
  canonicalHeadsign,
  sameCanonicalHeadsign,
} from "../config/destination-label";

describe("sameCanonicalHeadsign", () => {
  it("matches equivalent raw headsign strings", () => {
    expect(
      sameCanonicalHeadsign(
        "SOHO HOUSTON ST via CHURCH ST",
        "SOHO HOUSTON ST via CHURCH ST",
      ),
    ).toBe(true);
    expect(
      sameCanonicalHeadsign(
        "MIDTOWN via CHURCH ST via 6 AV",
        "MIDTOWN VIA CHURCH via MADISON AV",
      ),
    ).toBe(false);
  });

  it("treats distinct headsigns as different", () => {
    expect(
      sameCanonicalHeadsign(
        "SOHO HOUSTON ST via CHURCH ST",
        "MIDTOWN via CHURCH ST via 6 AV",
      ),
    ).toBe(false);
  });

  it("aligns with canonicalHeadsign output", () => {
    const raw = "SOHO HOUSTON ST via CHURCH ST";
    expect(canonicalHeadsign(raw)).toBe("Soho Houston St via Church St");
    expect(sameCanonicalHeadsign(raw, raw)).toBe(true);
  });
});
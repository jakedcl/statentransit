import { describe, expect, it } from "vitest";
import {
  canonicalHeadsign,
  mtaLabelForWrappedDisplay,
  sameCanonicalHeadsign,
  titleCaseMtaLabel,
} from "../config/destination-label";

describe("mtaLabelForWrappedDisplay", () => {
  const nbsp = "\u00A0";

  it("keeps a numbered street suffix on the same line as its number", () => {
    const raw = titleCaseMtaLabel("CENTRAL PARK SOUTH / 6 AV");
    expect(mtaLabelForWrappedDisplay(raw)).toBe(
      `Central Park South / 6${nbsp}Av`,
    );
  });

  it("glues directional numbered streets", () => {
    expect(mtaLabelForWrappedDisplay("W 15 St")).toBe(`W${nbsp}15${nbsp}St`);
  });

  it("keeps a named street suffix with the preceding word", () => {
    expect(mtaLabelForWrappedDisplay("Broadway / West Houston St")).toBe(
      `Broadway / West Houston${nbsp}St`,
    );
  });
});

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
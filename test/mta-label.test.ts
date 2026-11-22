import { describe, expect, it } from "vitest";
import {
  sectionHeadingForDest,
  shortHeadsign,
  titleCaseMtaLabel,
} from "../client/lib/mta-label";

describe("titleCaseMtaLabel", () => {
  it("title-cases MTA stop names", () => {
    expect(titleCaseMtaLabel("6 AV/W 15 ST")).toBe("6 Av / W 15 St");
    expect(titleCaseMtaLabel("WATCHOGUE RD/FREDERICK ST")).toBe(
      "Watchogue Rd / Frederick St",
    );
    expect(titleCaseMtaLabel('"victory Blvd / Perry Av"')).toBe(
      "Victory Blvd / Perry Av",
    );
  });
});

describe("shortHeadsign", () => {
  it("shortens all-caps headsigns", () => {
    expect(shortHeadsign("MIDTOWN via CHURCH ST via 6 AV")).toBe(
      "Midtown via 6 Av",
    );
  });
});

describe("sectionHeadingForDest", () => {
  it("maps to friendly section titles", () => {
    expect(sectionHeadingForDest("MIDTOWN via 6 AV")).toBe("To Midtown");
    expect(sectionHeadingForDest("PORT RICHMOND via WATCHOGUE RD")).toBe(
      "To Staten Island",
    );
  });
});
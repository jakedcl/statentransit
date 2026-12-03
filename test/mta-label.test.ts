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

  it.each([
    ["COLLEGE OF STATEN ISLAND/VICTORY BLVD", "College of Staten Island / Victory Blvd"],
    ["THE MALL AT THE PARK/ON THE PKWY", "The Mall at the Park / On the Pkwy"],
    ["1ST AV/2ND ST", "1st Av / 2nd St"],
    ["PIER ii/SI FERRY AT BAY ST", "Pier II / SI Ferry at Bay St"],
    ["PORT RICHMOND VIA CLOVE RD", "Port Richmond via Clove Rd"],
    [" ", ""],
    [undefined, ""],
  ])("formats %s as %s", (raw, label) => {
    expect(titleCaseMtaLabel(raw)).toBe(label);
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

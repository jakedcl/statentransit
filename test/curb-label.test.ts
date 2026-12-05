import { describe, expect, it } from "vitest";
import {
  curbDisplayName,
  formatCurbIncludesLine,
} from "../client/lib/curb-label";

const members = [
  { stopId: "404208", name: "BROADWAY/WORTH ST" },
  { stopId: "905216", name: "BROADWAY/THOMAS ST" },
  { stopId: "400163", name: "BROADWAY/THOMAS ST" },
];

describe("formatCurbIncludesLine", () => {
  it("lists every member name under the combined title", () => {
    expect(
      formatCurbIncludesLine(members, "BROADWAY/WORTH & THOMAS ST"),
    ).toBe("Includes Broadway/Worth St, Broadway/Thomas St");
  });

  it("lists the other names when the title is the searched stop", () => {
    expect(formatCurbIncludesLine(members, "BROADWAY/THOMAS ST")).toBe(
      "Includes Broadway/Worth St",
    );
  });
});

describe("curbDisplayName", () => {
  it("uses the searched stop's own name, not the combined title", () => {
    expect(
      curbDisplayName("BROADWAY/WORTH & THOMAS ST", members, "905216"),
    ).toBe("BROADWAY/THOMAS ST");
  });
});

import { describe, expect, it } from "vitest";
import { stopCode } from "../client/lib/mta-label";

describe("stopCode", () => {
  it("strips the MTA feed prefix to the number on the stop sign", () => {
    expect(stopCode("MTA_200535")).toBe("200535");
    expect(stopCode("MTA NYCT_200535")).toBe("200535");
  });
  it("leaves bare codes alone", () => {
    expect(stopCode("200535")).toBe("200535");
  });
});

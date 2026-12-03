import { describe, expect, it } from "vitest";
import {
  parseLatParam,
  parseLonParam,
  parseOptionalAtParam,
} from "../src/security/query-params";

describe("parseOptionalAtParam", () => {
  it("defaults to now when omitted", () => {
    const parsed = parseOptionalAtParam(undefined);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(Date.now() - parsed.date.getTime()).toBeLessThan(5000);
    }
  });

  it("accepts ISO timestamps", () => {
    const parsed = parseOptionalAtParam("2025-06-01T12:00:00.000Z");
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.date.toISOString()).toBe("2025-06-01T12:00:00.000Z");
    }
  });

  it("rejects garbage", () => {
    const parsed = parseOptionalAtParam("garbage");
    expect(parsed.ok).toBe(false);
  });
});

describe("parseLatParam / parseLonParam", () => {
  it("rejects NaN and huge values", () => {
    expect(parseLatParam("abc").ok).toBe(false);
    expect(parseLonParam("xyz").ok).toBe(false);
    expect(parseLatParam("99999999").ok).toBe(false);
  });

  it("accepts in-range coords", () => {
    const lat = parseLatParam("40.643");
    const lon = parseLonParam("-74.073");
    expect(lat.ok && lon.ok).toBe(true);
    if (lat.ok && lon.ok) {
      expect(lat.value).toBeCloseTo(40.643);
      expect(lon.value).toBeCloseTo(-74.073);
    }
  });
});
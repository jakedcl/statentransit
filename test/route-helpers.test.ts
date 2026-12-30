import { describe, expect, it } from "vitest";
import { parseTravelDirectionFilter } from "../src/routes/route-helpers";

describe("parseTravelDirectionFilter", () => {
  it("accepts filters and normalizes both to all", () => {
    expect(parseTravelDirectionFilter(undefined)).toBe("all");
    expect(parseTravelDirectionFilter("both")).toBe("all");
    expect(parseTravelDirectionFilter("to_manhattan")).toBe("to_manhattan");
    expect(parseTravelDirectionFilter("to_staten_island")).toBe("to_staten_island");
    expect(parseTravelDirectionFilter("nope")).toBe("all");
  });
});
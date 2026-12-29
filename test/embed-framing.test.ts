import { describe, expect, it } from "vitest";
import { isSpaAppPath } from "../src/spa-routes";

describe("SPA shell framing paths", () => {
  it("serves the index shell for home and app routes", () => {
    expect(isSpaAppPath("/")).toBe(true);
    expect(isSpaAppPath("/plan")).toBe(true);
    expect(isSpaAppPath("/stop/200535")).toBe(true);
    expect(isSpaAppPath("/api/health")).toBe(false);
    expect(isSpaAppPath("/styles.css")).toBe(false);
    expect(isSpaAppPath("/favicon.svg")).toBe(false);
  });
});
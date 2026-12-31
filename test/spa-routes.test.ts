import { describe, expect, it } from "vitest";
import { isSpaAppPath, isStaticAssetPath } from "../src/spa-routes";

describe("spa route matching", () => {
  it("knows app shell paths", () => {
    expect(isSpaAppPath("/")).toBe(true);
    expect(isSpaAppPath("/plan")).toBe(true);
    expect(isSpaAppPath("/privacy")).toBe(true);
    expect(isSpaAppPath("/about")).toBe(true);
    expect(isSpaAppPath("/welcome")).toBe(true);
    expect(isSpaAppPath("/stop/404197")).toBe(true);
    expect(isSpaAppPath("/stop/sif:stgeorge")).toBe(true);
    expect(isSpaAppPath("/stop/sif%3Awhitehall")).toBe(true);
    expect(isSpaAppPath("/stop/nycf:137")).toBe(true);
    expect(isSpaAppPath("/stop/nycf%3A87")).toBe(true);
    expect(isSpaAppPath("/ferry/boat-1")).toBe(true);
    expect(isSpaAppPath("/route/SIM3C")).toBe(true);
    expect(isSpaAppPath("/nope")).toBe(false);
  });

  it("detects static asset URLs", () => {
    expect(isStaticAssetPath("/favicon.svg")).toBe(true);
    expect(isStaticAssetPath("/assets/index-abc.js")).toBe(true);
    expect(isStaticAssetPath("/plan")).toBe(false);
  });
});
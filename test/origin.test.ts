import { describe, expect, it } from "vitest";
import {
  isAllowedAppHost,
  isAllowedBrowserRequest,
} from "../src/security/origin";

describe("isAllowedAppHost", () => {
  it("allows preview workers, production, and localhost", () => {
    expect(isAllowedAppHost("localhost")).toBe(true);
    expect(
      isAllowedAppHost(
        "lurk-trip-planner-fix-523d-statentransit.statentransit.workers.dev",
      ),
    ).toBe(true);
    expect(isAllowedAppHost("statentransit.dcldev.com")).toBe(true);
    expect(isAllowedAppHost("simbus.app")).toBe(true);
    expect(isAllowedAppHost("www.simbus.app")).toBe(true);
    expect(isAllowedAppHost("evil.example.com")).toBe(false);
  });
});

describe("isAllowedBrowserRequest", () => {
  it("allows missing Origin (same-origin fetch)", () => {
    const req = new Request("https://statentransit.dcldev.com/api/geocode?q=x");
    expect(isAllowedBrowserRequest(req)).toBe(true);
  });

  it("allows workers.dev Origin header", () => {
    const req = new Request("https://x/api/geocode?q=x", {
      headers: {
        Origin: "https://lurk-trip-planner-fix-523d-statentransit.statentransit.workers.dev",
      },
    });
    expect(isAllowedBrowserRequest(req)).toBe(true);
  });

  it("allows simbus.app Origin header", () => {
    const req = new Request("https://simbus.app/api/network/lines", {
      headers: { Origin: "https://simbus.app" },
    });
    expect(isAllowedBrowserRequest(req)).toBe(true);
    const www = new Request("https://www.simbus.app/api/network/lines", {
      headers: { Origin: "https://www.simbus.app" },
    });
    expect(isAllowedBrowserRequest(www)).toBe(true);
  });

  it("rejects disallowed Origin", () => {
    const req = new Request("https://x/api/geocode?q=x", {
      headers: { Origin: "https://evil.test" },
    });
    expect(isAllowedBrowserRequest(req)).toBe(false);
  });

  it("allows production when only Host is set (proxy)", () => {
    const req = new Request("https://statentransit.dcldev.com/api/geocode?q=x", {
      headers: { Host: "statentransit.dcldev.com" },
    });
    expect(isAllowedBrowserRequest(req)).toBe(true);
  });
});
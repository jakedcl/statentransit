import { beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";
import { placeLabelCacheKey } from "../src/mta/reverse-geocode";
import { rateLimitByIp } from "../src/security/rate-limit";

vi.mock("../src/security/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/security/rate-limit")>()),
  rateLimitByIp: vi.fn(async () => ({ ok: true })),
}));

const origin = "http://localhost";
const coords = {
  startLat: "40.741",
  startLon: "-73.9897",
  endLat: "40.6087",
  endLon: "-74.153",
};

function request(path: string) {
  return app.request(origin + path, { headers: { Origin: origin } });
}

function plan(params: Record<string, string>) {
  return request("/api/trip/plan?" + new URLSearchParams(params));
}

describe("planner and geocode request validation", () => {
  beforeEach(() => vi.mocked(rateLimitByIp).mockResolvedValue({ ok: true }));

  it.each(["", "NaN", "Infinity", "0xff", "not numeric"])("rejects coordinate %j", async (startLat) => {
    const response = await plan({ ...coords, startLat });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "invalid_coords" });
  });

  it.each(["not an ISO date"])("rejects an invalid at value %j", async (at) => {
    const response = await plan({ ...coords, at });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "invalid_at" });
  });

  it.each(["/api/geocode", "/api/geocode/stops"])("caps the search query at %s", async (path) => {
    const response = await request(path + "?q=" + "x".repeat(121));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "q must be 120 characters or fewer", results: [] });
  });

  it.each(["/api/geocode?q=Flatiron", "/api/trip/plan"])("sends Retry-After for %s", async (path) => {
    vi.mocked(rateLimitByIp).mockResolvedValue({ ok: false, retryAfter: 31 });
    const response = await request(path);
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("31");
    expect(await response.json()).toMatchObject({ retryAfter: 31 });
  });

  it("uses four decimals only to key the reverse-geocode cache", () => {
    expect(placeLabelCacheKey(40.741025, -73.98966)).toBe(
      "https://statentransit.internal/place-label/40.7410/-73.9897",
    );
  });
});

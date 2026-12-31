import { beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";
import { placeLabelCacheKey } from "../src/mta/reverse-geocode";
import { rateLimitByIp } from "../src/security/rate-limit";

vi.mock("../src/security/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/security/rate-limit")>()),
  rateLimitByIp: vi.fn(async () => ({ ok: true })),
}));

const origin = "http://localhost";

function request(path: string) {
  return app.request(origin + path, { headers: { Origin: origin } });
}

describe("geocode request validation", () => {
  beforeEach(() => vi.mocked(rateLimitByIp).mockResolvedValue({ ok: true }));

  it.each(["/api/geocode", "/api/geocode/stops"])("caps the search query at %s", async (path) => {
    const response = await request(path + "?q=" + "x".repeat(121));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "q must be 120 characters or fewer", results: [] });
  });

  it.each(["/api/geocode?q=Flatiron"])("sends Retry-After for %s", async (path) => {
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

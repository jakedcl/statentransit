import { describe, expect, it, vi, afterEach } from "vitest";

vi.mock("../client/lib/api", () => ({
  fetchNearbyRoutes: vi.fn(),
}));

import { fetchNearbyRoutes } from "../client/lib/api";
import { resolvePlaceAt } from "../client/lib/trip-start-location";

describe("resolvePlaceAt", () => {
  afterEach(() => vi.clearAllMocks());

  it("accepts a Manhattan start without blocking", async () => {
    vi.mocked(fetchNearbyRoutes).mockResolvedValue({
      direction: "from_city",
      asOf: new Date().toISOString(),
      results: [],
      placeLabel: "Flatiron District, Manhattan",
      userOnStatenIsland: false,
    });
    const result = await resolvePlaceAt(40.7396, -73.9897);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.label).toBe("Flatiron District, Manhattan");
    expect(result.userOnStatenIsland).toBe(false);
  });
});
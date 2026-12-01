import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchGeosearch, geocodeCacheKey } from "../src/mta/geosearch";

describe("geocodeCacheKey", () => {
  it("uses v2 namespace", () => {
    expect(geocodeCacheKey("pearl")).toContain("/geocode/v2/");
  });
});

describe("fetchGeosearch", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("calls v2 autocomplete and parses features", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          features: [
            {
              geometry: { coordinates: [-74.1, 40.63] },
              properties: { label: "33 SOUTH STREET, Staten Island, NY" },
            },
          ],
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const out = await fetchGeosearch("33 s");
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("/v2/autocomplete");
    expect(out[0]?.label).toContain("33 SOUTH");
  });
});
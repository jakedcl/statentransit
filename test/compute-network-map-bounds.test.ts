import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NETWORK_MAP_ROUTE_BOUNDS } from "../config/network-map-bounds.generated.ts";
import { boundsFromLineFeatures } from "../scripts/compute-network-map-bounds.mjs";

describe("compute-network-map-bounds", () => {
  it("envelopes all bundled SIM line geometry", () => {
    const artifact = JSON.parse(
      readFileSync(join(import.meta.dirname, "../src/data/network-map-lines.json"), "utf8"),
    );
    const raw = boundsFromLineFeatures(artifact.lines);
    expect(NETWORK_MAP_ROUTE_BOUNDS.latMin).toBeLessThanOrEqual(raw.south);
    expect(NETWORK_MAP_ROUTE_BOUNDS.latMax).toBeGreaterThanOrEqual(raw.north);
    expect(NETWORK_MAP_ROUTE_BOUNDS.lonMin).toBeLessThanOrEqual(raw.west);
    expect(NETWORK_MAP_ROUTE_BOUNDS.lonMax).toBeGreaterThanOrEqual(raw.east);
  });
});
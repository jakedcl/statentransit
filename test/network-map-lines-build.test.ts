import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const LINES_PATH = join(
  import.meta.dirname,
  "../src/data/network-map-lines.json",
);

describe("network-map-lines.json", () => {
  it("is precomputed with route filter properties", () => {
    const artifact = JSON.parse(readFileSync(LINES_PATH, "utf8"));
    expect(artifact.stats.chevronFeatures).toBeLessThan(40);
    expect(artifact.stats.lineFeatures).toBeGreaterThan(100);
    const line = artifact.lines.features[0];
    expect(line.properties.route).toBeTruthy();
    expect(artifact.chevrons.features.every((f: { properties: { route: string } }) => f.properties.route)).toBe(true);
  });
});
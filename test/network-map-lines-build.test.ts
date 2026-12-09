import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const DATA_DIR = join(import.meta.dirname, "../src/data");
const readJson = (name: string) => JSON.parse(readFileSync(join(DATA_DIR, name), "utf8"));

type LineFeature = { properties: { route: string; dir: number; color: string } };

describe("network-map-lines.json", () => {
  it("has one feature per route-direction with route, dir, and color", () => {
    const artifact = readJson("network-map-lines.json");
    const features = artifact.lines.features as LineFeature[];
    expect(artifact.stats.lineFeatures).toBe(features.length);
    expect(features.length).toBeGreaterThanOrEqual(50);
    const keys = features.map((f) => `${f.properties.route}:${f.properties.dir}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const f of features) {
      expect(f.properties.route).toMatch(/^SIM/);
      expect([0, 1]).toContain(f.properties.dir);
      expect(f.properties.color).toBeTruthy();
    }
    expect(artifact).not.toHaveProperty("chevrons");
  });

  it("draws every route in the SIM timetable", () => {
    const timetable = readJson("gtfs-timetable.json");
    const artifact = readJson("network-map-lines.json");
    const features = artifact.lines.features as LineFeature[];
    const routesWithLines = new Set(features.map((f) => f.properties.route));
    for (const short of timetable.r as string[]) {
      expect(routesWithLines.has(short)).toBe(true);
    }
  });

  it("uses MTA Current Bus Routes for in-dataset routes with GTFS fallback for the rest", () => {
    const artifact = readJson("network-map-lines.json");
    const map = readJson("gtfs-network-map.json");
    expect(artifact.geometrySource).toBe("mta-current-bus-routes");
    expect(map.geometry.source).toBe("mta-current-bus-routes");
    expect(map.geometry.unmatched).toBe(0);
    expect(map.geometry.gtfsShapeFallback).toBeGreaterThan(0);
  });
});

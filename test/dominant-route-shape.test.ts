import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("network map route directions", () => {
  it("uses one shapeRef per route and direction_id", () => {
    const networkMap = JSON.parse(
      readFileSync(
        join(import.meta.dirname, "../src/data/gtfs-network-map.json"),
        "utf8",
      ),
    );
    for (const [route, meta] of Object.entries(networkMap.routes)) {
      const refs = (meta.directions ?? []).map((d: { shapeRef: string }) =>
        d.shapeRef ? `${route}:${d.directionId}:${d.shapeRef}` : null,
      );
      expect(refs.filter(Boolean).length).toBeGreaterThan(0);
      const shapeIds = new Set(
        meta.directions
          ?.map((d: { shapeRef: string | null }) => d.shapeRef)
          .filter(Boolean),
      );
      expect(shapeIds.size).toBe(meta.directions?.length ?? 0);
    }
  });
});
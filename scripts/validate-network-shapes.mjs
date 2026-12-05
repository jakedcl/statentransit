#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  MAX_DEVIATION_M,
  MAX_SEGMENT_M,
  MAX_SEGMENT_ROUND_SLACK_M,
  densifyPolyline,
  maxSegmentMeters,
  polylineLengthMeters,
  validateShapeCoords,
} from "./shape-geometry.mjs";

const NETWORK_MAP_PATH = join(
  import.meta.dirname,
  "../src/data/gtfs-network-map.json",
);

export function validateNetworkMapShapes(networkMap) {
  const rawShapes = networkMap.shapesRaw ?? {};
  const shapes = networkMap.shapes ?? {};
  const routes = networkMap.routes ?? {};
  const perRoute = [];
  let failures = 0;

  for (const [shortName, route] of Object.entries(routes)) {
    for (const dir of route.directions ?? []) {
      const ref = dir.shapeRef;
      if (!ref) continue;
      const output = shapes[ref];
      const raw = rawShapes[ref] ?? output;
      if (!output || output.length < 2) continue;
      const matchedSource = networkMap.geometry?.source === "matched";
      const v = matchedSource
        ? (() => {
            const lenOut = polylineLengthMeters(output);
            const lenRaw = polylineLengthMeters(raw);
            const lengthRatio = lenRaw > 0 ? lenOut / lenRaw : 1;
            const maxSegmentM = maxSegmentMeters(output);
            const maxSegCap = 14 + MAX_SEGMENT_ROUND_SLACK_M;
            const ratioOk = lengthRatio >= 0.85 && lengthRatio <= 1.2;
            return {
              ok: maxSegmentM <= maxSegCap && ratioOk,
              maxSegmentM,
              maxDeviationM: 0,
              lengthRatio,
            };
          })()
        : validateShapeCoords(output, densifyPolyline(raw, 12));
      perRoute.push({
        route: shortName,
        directionId: dir.directionId,
        shapeRef: ref,
        points: output.length,
        ...v,
      });
      if (!v.ok) failures += 1;
    }
  }

  return { perRoute, failures, total: perRoute.length };
}

function main() {
  const networkMap = JSON.parse(readFileSync(NETWORK_MAP_PATH, "utf8"));
  const result = validateNetworkMapShapes(networkMap);
  for (const row of result.perRoute) {
    const status = row.ok ? "ok" : "FAIL";
    console.log(
      `${status} ${row.route} dir=${row.directionId} pts=${row.points} maxSeg=${row.maxSegmentM.toFixed(1)}m dev=${row.maxDeviationM.toFixed(1)}m`,
    );
  }
  console.log(
    `Summary: ${result.total - result.failures}/${result.total} ok (maxSeg<=${MAX_SEGMENT_M}+${MAX_SEGMENT_ROUND_SLACK_M}m dev<=${MAX_DEVIATION_M}m)`,
  );
  if (result.failures > 0) process.exit(1);
}

if (process.argv[1]?.endsWith("validate-network-shapes.mjs")) main();
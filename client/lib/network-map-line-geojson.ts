import { routeMapColor } from "@config/route-palette";
import type { NetworkMapData } from "./types";

type LatLng = [number, number];

export type NetworkLineFeatureProps = {
  kind: "solid" | "shared";
  color: string;
  routes?: string;
  /** MapLibre line-dasharray (lead-gap phase encoded for shared overlaps). */
  dasharray?: number[];
};

export type NetworkChevronFeatureProps = {
  bidirectional: number;
  color: string;
};

/** ~15 m — must match scripts/network-map-graph.mjs SHARED_EDGE_SNAP_DEG */
const SHARED_EDGE_SNAP_DEG = 0.00014;

function roundShared(n: number): number {
  return Math.round(n / SHARED_EDGE_SNAP_DEG) * SHARED_EDGE_SNAP_DEG;
}

function roundKey(lat: number, lon: number): string {
  return `${roundShared(lat)},${roundShared(lon)}`;
}

function edgeKey(a: LatLng, b: LatLng): string {
  const ka = roundKey(a[0], a[1]);
  const kb = roundKey(b[0], b[1]);
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
}

function parseEdgeKey(key: string): { a: LatLng; b: LatLng } | null {
  const [ka, kb] = key.split("|");
  if (!ka || !kb) return null;
  const parse = (s: string): LatLng | null => {
    const [lat, lon] = s.split(",").map(Number);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return [lat, lon];
  };
  const a = parse(ka);
  const b = parse(kb);
  if (!a || !b) return null;
  return { a, b };
}

/** Actual shape segment (not 15 m snap) for drawing shared overlaps. */
function shapeSegmentForEdge(
  data: NetworkMapData,
  key: string,
  hidden: Set<string>,
): { a: LatLng; b: LatLng } | null {
  for (const [shortName, route] of Object.entries(data.routes)) {
    if (hidden.has(shortName)) continue;
    for (const dir of route.directions) {
      const shape =
        dir.shapeRef && data.shapes?.[dir.shapeRef]
          ? data.shapes[dir.shapeRef]
          : null;
      if (!shape || shape.length < 2) continue;
      for (let i = 0; i < shape.length - 1; i++) {
        const a: LatLng = [shape[i][0], shape[i][1]];
        const b: LatLng = [shape[i + 1][0], shape[i + 1][1]];
        if (edgeKey(a, b) === key) return { a, b };
      }
    }
  }
  return null;
}

function sharedBidirectional(
  key: string,
  routes: string[],
  data: NetworkMapData,
): boolean {
  const dirs = data.multiEdgeDirs?.[key];
  if (!dirs) return false;
  let pos = false;
  let neg = false;
  for (const route of routes) {
    if (dirs[route] === 1) pos = true;
    if (dirs[route] === -1) neg = true;
  }
  return pos && neg;
}

/** Built once per map data + hidden-route set (not on pan/zoom). */
export function buildNetworkLineGeojson(
  data: NetworkMapData,
  hidden: Set<string>,
): {
  lines: GeoJSON.FeatureCollection<GeoJSON.LineString, NetworkLineFeatureProps>;
  chevrons: GeoJSON.FeatureCollection<
    GeoJSON.LineString,
    NetworkChevronFeatureProps
  >;
} {
  const lineFeatures: GeoJSON.Feature<GeoJSON.LineString, NetworkLineFeatureProps>[] =
    [];
  const chevronFeatures: GeoJSON.Feature<
    GeoJSON.LineString,
    NetworkChevronFeatureProps
  >[] = [];
  const sharedKeys = new Set<string>();
  const chevronKeys = new Set<string>();

  const pushChevron = (
    a: LatLng,
    b: LatLng,
    bidirectional: boolean,
    color: string,
  ) => {
    const key = `${a[0]},${a[1]}|${b[0]},${b[1]}|${bidirectional ? "b" : "u"}`;
    if (chevronKeys.has(key)) return;
    chevronKeys.add(key);
    chevronFeatures.push({
      type: "Feature",
      properties: {
        bidirectional: bidirectional ? 1 : 0,
        color,
      },
      geometry: {
        type: "LineString",
        coordinates: [
          [a[1], a[0]],
          [b[1], b[0]],
        ],
      },
    });
  };

  const multi = data.multiEdges ?? [];
  for (const [key, routes] of multi) {
    const visible = routes.filter((r) => !hidden.has(r));
    if (visible.length < 2) continue;
    const segment = shapeSegmentForEdge(data, key, hidden);
    const ends = segment ?? parseEdgeKey(key);
    if (!ends) continue;
    sharedKeys.add(key);
    const bidirectional = sharedBidirectional(key, visible, data);
    const color = routeMapColor(visible[0]);
    const n = visible.length;
    const dash = 12;
    const gap = 3;
    const cycle = n * (dash + gap);
    const segCoords: [number, number][] = [
      [ends.a[1], ends.a[0]],
      [ends.b[1], ends.b[0]],
    ];
    visible.forEach((route, index) => {
      const lead = index * (dash + gap);
      const dasharray =
        lead > 0
          ? [0, lead, dash, Math.max(gap, cycle - dash - lead)]
          : [dash, cycle - dash];
      lineFeatures.push({
        type: "Feature",
        properties: {
          kind: "shared",
          color: routeMapColor(route),
          routes: route,
          dasharray,
        },
        geometry: {
          type: "LineString",
          coordinates: segCoords,
        },
      });
    });
    pushChevron(ends.a, ends.b, bidirectional, color);
  }

  for (const [shortName, route] of Object.entries(data.routes)) {
    if (hidden.has(shortName)) continue;
    const color = routeMapColor(shortName);
    for (const dir of route.directions) {
      const shape =
        dir.shapeRef && data.shapes?.[dir.shapeRef]
          ? data.shapes[dir.shapeRef]
          : null;
      if (!shape || shape.length < 2) continue;
      let current: LatLng[] = [];
      for (let i = 0; i < shape.length - 1; i++) {
        const a: LatLng = [shape[i][0], shape[i][1]];
        const b: LatLng = [shape[i + 1][0], shape[i + 1][1]];
        const key = edgeKey(a, b);
        if (sharedKeys.has(key)) {
          if (current.length >= 2) {
            lineFeatures.push({
              type: "Feature",
              properties: { kind: "solid", color },
              geometry: {
                type: "LineString",
                coordinates: current.map(([lat, lon]) => [lon, lat]),
              },
            });
            for (let j = 0; j < current.length - 1; j++) {
              pushChevron(
                current[j],
                current[j + 1],
                false,
                color,
              );
            }
          }
          current = [b];
          continue;
        }
        if (current.length === 0) current.push(a);
        current.push(b);
        pushChevron(a, b, false, color);
      }
      if (current.length >= 2) {
        lineFeatures.push({
          type: "Feature",
          properties: { kind: "solid", color },
          geometry: {
            type: "LineString",
            coordinates: current.map(([lat, lon]) => [lon, lat]),
          },
        });
      }
    }
  }

  return {
    lines: { type: "FeatureCollection", features: lineFeatures },
    chevrons: { type: "FeatureCollection", features: chevronFeatures },
  };
}
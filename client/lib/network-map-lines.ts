import { routeMapColor } from "@config/route-palette";
import type { NetworkMapData } from "./types";

type LatLng = [number, number];

export type NetworkLineLayers = {
  root: import("leaflet").LayerGroup;
  clear: () => void;
};

type EdgeMeta = {
  a: LatLng;
  b: LatLng;
  routes: string[];
};

function roundKey(lat: number, lon: number): string {
  const r = (n: number) => Math.round(n * 1e4) / 1e4;
  return `${r(lat)},${r(lon)}`;
}

function edgeKey(a: LatLng, b: LatLng): string {
  const ka = roundKey(a[0], a[1]);
  const kb = roundKey(b[0], b[1]);
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
}

function bearingDegrees(a: LatLng, b: LatLng): number {
  const lat1 = (a[0] * Math.PI) / 180;
  const lat2 = (b[0] * Math.PI) / 180;
  const dLon = ((b[1] - a[1]) * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function distanceMeters(a: LatLng, b: LatLng): number {
  const r = 6371000;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLon = ((b[1] - a[1]) * Math.PI) / 180;
  const lat1 = (a[0] * Math.PI) / 180;
  const lat2 = (b[0] * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)));
}

function interpolate(a: LatLng, b: LatLng, t: number): LatLng {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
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

function collectShapeEdges(
  data: NetworkMapData,
  hidden: Set<string>,
): Map<string, EdgeMeta> {
  const edges = new Map<string, EdgeMeta>();
  if (data.multiEdges?.length) {
    for (const [key, routes] of data.multiEdges) {
      const visible = routes.filter((r) => !hidden.has(r));
      if (visible.length < 2) continue;
      const ends = parseEdgeKey(key);
      if (!ends) continue;
      edges.set(key, { a: ends.a, b: ends.b, routes: [...visible].sort() });
    }
    return edges;
  }
  for (const [shortName, route] of Object.entries(data.routes)) {
    if (hidden.has(shortName)) continue;
    for (const dir of route.directions) {
      const shape =
        dir.shapeRef && data.shapes[dir.shapeRef]
          ? data.shapes[dir.shapeRef]
          : null;
      if (!shape || shape.length < 2) continue;
      for (let i = 0; i < shape.length - 1; i++) {
        const a: LatLng = [shape[i][0], shape[i][1]];
        const b: LatLng = [shape[i + 1][0], shape[i + 1][1]];
        const key = edgeKey(a, b);
        let meta = edges.get(key);
        if (!meta) {
          meta = { a, b, routes: [] };
          edges.set(key, meta);
        }
        if (!meta.routes.includes(shortName)) meta.routes.push(shortName);
      }
    }
  }
  for (const meta of edges.values()) {
    meta.routes.sort();
  }
  return edges;
}

function addArrowMarkers(
  L: typeof import("leaflet"),
  map: import("leaflet").Map,
  group: import("leaflet").LayerGroup,
  a: LatLng,
  b: LatLng,
  color: string,
  reverse = false,
) {
  const len = distanceMeters(a, b);
  if (len < 40) return;
  const spacing = 120;
  const count = Math.min(6, Math.max(1, Math.floor(len / spacing)));
  const deg = bearingDegrees(a, b) + (reverse ? 180 : 0);
  for (let i = 1; i <= count; i++) {
    const t = i / (count + 1);
    const pos = interpolate(a, b, t);
    const icon = L.divIcon({
      className: "network-line-arrow",
      html: `<span class="network-line-arrow__glyph" style="--arrow-color:${color};--arrow-deg:${deg}deg"></span>`,
      iconSize: [12, 12],
      iconAnchor: [6, 6],
    });
    L.marker(pos, { icon, interactive: false, keyboard: false }).addTo(group);
  }
}

function drawAlternatingEdge(
  L: typeof import("leaflet"),
  group: import("leaflet").LayerGroup,
  a: LatLng,
  b: LatLng,
  routes: string[],
) {
  const slices = routes.length;
  for (let i = 0; i < slices; i++) {
    const t0 = i / slices;
    const t1 = (i + 1) / slices;
    const from = interpolate(a, b, t0);
    const to = interpolate(a, b, t1);
    const color = routeMapColor(routes[i]);
    L.polyline([from, to], {
      color,
      weight: 5,
      opacity: 0.95,
      lineCap: "butt",
      lineJoin: "round",
    }).addTo(group);
  }
}

export function syncNetworkRouteLines(
  L: typeof import("leaflet"),
  map: import("leaflet").Map,
  data: NetworkMapData,
  hidden: Set<string>,
): NetworkLineLayers {
  const root = L.layerGroup().addTo(map);
  const edges = collectShapeEdges(data, hidden);
  const sharedKeys = new Set<string>();
  for (const [key, meta] of edges) {
    if (meta.routes.length >= 2) sharedKeys.add(key);
  }

  const sharedGroup = L.layerGroup().addTo(root);
  for (const key of sharedKeys) {
    const meta = edges.get(key);
    if (!meta) continue;
    drawAlternatingEdge(L, sharedGroup, meta.a, meta.b, meta.routes);
    const forward = meta.routes[0];
    const reverse = meta.routes[1] ?? meta.routes[0];
    addArrowMarkers(
      L,
      map,
      sharedGroup,
      meta.a,
      meta.b,
      routeMapColor(forward),
    );
    if (meta.routes.length >= 2) {
      addArrowMarkers(
        L,
        map,
        sharedGroup,
        meta.a,
        meta.b,
        routeMapColor(reverse),
        true,
      );
    }
  }

  for (const [shortName, route] of Object.entries(data.routes)) {
    if (hidden.has(shortName)) continue;
    const color = routeMapColor(shortName);
    const routeGroup = L.layerGroup().addTo(root);
    for (const dir of route.directions) {
      const shape =
        dir.shapeRef && data.shapes[dir.shapeRef]
          ? data.shapes[dir.shapeRef]
          : null;
      if (!shape || shape.length < 2) continue;
      const chunks: LatLng[][] = [];
      let current: LatLng[] = [];
      for (let i = 0; i < shape.length - 1; i++) {
        const a: LatLng = [shape[i][0], shape[i][1]];
        const b: LatLng = [shape[i + 1][0], shape[i + 1][1]];
        const key = edgeKey(a, b);
        if (sharedKeys.has(key)) {
          if (current.length >= 2) chunks.push(current);
          current = [b];
          continue;
        }
        if (current.length === 0) current.push(a);
        current.push(b);
      }
      if (current.length >= 2) chunks.push(current);
      for (const chunk of chunks) {
        const line = L.polyline(chunk, {
          color,
          weight: 4,
          opacity: 0.9,
          lineCap: "round",
          lineJoin: "round",
        });
        line.addTo(routeGroup);
        for (let i = 0; i < chunk.length - 1; i++) {
          addArrowMarkers(
            L,
            map,
            routeGroup,
            chunk[i],
            chunk[i + 1],
            color,
          );
        }
      }
    }
  }

  return {
    root,
    clear: () => {
      root.remove();
    },
  };
}
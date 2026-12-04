import { routeMapColor } from "@config/route-palette";
import type { NetworkMapData } from "./types";

type LatLng = [number, number];

export type NetworkLineLayers = {
  root: import("leaflet").Layer;
  clear: () => void;
};

const ARROW_MIN_ZOOM = 14;
const ARROW_SPACING_PX = 105;
const ARROW_HEAD_PX = 12;
const SHARED_DASH_PX = 12;

type LineChunk = {
  points: LatLng[];
  color: string;
  weight: number;
};

type SharedEdge = {
  a: LatLng;
  b: LatLng;
  routes: string[];
};

type ArrowSegment = {
  a: LatLng;
  b: LatLng;
  color: string;
  reverse?: boolean;
};

type LineArtSpec = {
  chunks: LineChunk[];
  shared: SharedEdge[];
  arrows: ArrowSegment[];
};

type LinesLayer = import("leaflet").Layer & {
  setSpec: (spec: LineArtSpec) => void;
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

function bearingRadians(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.atan2(b.y - a.y, b.x - a.x);
}

function segmentInBounds(
  map: import("leaflet").Map,
  a: LatLng,
  b: LatLng,
): boolean {
  const bounds = map.getBounds().pad(0.08);
  return bounds.contains(a) || bounds.contains(b) ||
    bounds.contains([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
}

function buildSpec(data: NetworkMapData, hidden: Set<string>): LineArtSpec {
  const chunks: LineChunk[] = [];
  const shared: SharedEdge[] = [];
  const arrows: ArrowSegment[] = [];
  const sharedKeys = new Set<string>();

  if (data.multiEdges?.length) {
    for (const [key, routes] of data.multiEdges) {
      const visible = routes.filter((r) => !hidden.has(r));
      if (visible.length < 2) continue;
      const ends = parseEdgeKey(key);
      if (!ends) continue;
      sharedKeys.add(key);
      shared.push({ a: ends.a, b: ends.b, routes: [...visible].sort() });
      const forward = visible[0];
      const reverse = visible[1] ?? visible[0];
      arrows.push({
        a: ends.a,
        b: ends.b,
        color: routeMapColor(forward),
      });
      if (visible.length >= 2) {
        arrows.push({
          a: ends.a,
          b: ends.b,
          color: routeMapColor(reverse),
          reverse: true,
        });
      }
    }
  } else {
    const edges = new Map<string, { a: LatLng; b: LatLng; routes: string[] }>();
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
    for (const [key, meta] of edges) {
      meta.routes.sort();
      if (meta.routes.length >= 2) {
        sharedKeys.add(key);
        shared.push({ a: meta.a, b: meta.b, routes: meta.routes });
        arrows.push({ a: meta.a, b: meta.b, color: routeMapColor(meta.routes[0]) });
        arrows.push({
          a: meta.a,
          b: meta.b,
          color: routeMapColor(meta.routes[1] ?? meta.routes[0]),
          reverse: true,
        });
      }
    }
  }

  for (const [shortName, route] of Object.entries(data.routes)) {
    if (hidden.has(shortName)) continue;
    const color = routeMapColor(shortName);
    for (const dir of route.directions) {
      const shape =
        dir.shapeRef && data.shapes[dir.shapeRef]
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
            chunks.push({ points: current, color, weight: 4 });
          }
          current = [b];
          continue;
        }
        if (current.length === 0) current.push(a);
        current.push(b);
        arrows.push({ a, b, color });
      }
      if (current.length >= 2) {
        chunks.push({ points: current, color, weight: 4 });
      }
    }
  }

  return { chunks, shared, arrows };
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  color: string,
) {
  const size = ARROW_HEAD_PX;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.72, size * 0.62);
  ctx.lineTo(-size * 0.72, -size * 0.62);
  ctx.closePath();
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawArrowsAlongSegment(
  ctx: CanvasRenderingContext2D,
  map: import("leaflet").Map,
  a: LatLng,
  b: LatLng,
  color: string,
  reverse: boolean,
) {
  if (!segmentInBounds(map, a, b)) return;
  const p1 = map.latLngToLayerPoint(a);
  const p2 = map.latLngToLayerPoint(b);
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < 36) return;
  let angle = bearingRadians(p1, p2);
  if (reverse) angle += Math.PI;
  const count = Math.min(8, Math.max(1, Math.floor(len / ARROW_SPACING_PX)));
  for (let i = 1; i <= count; i++) {
    const t = i / (count + 1);
    const x = p1.x + dx * t;
    const y = p1.y + dy * t;
    drawArrowHead(ctx, x, y, angle, color);
  }
}

function createLinesLayer(L: typeof import("leaflet")): LinesLayer {
  const Layer = L.Layer.extend({
    initialize(this: LinesLayer & { _spec: LineArtSpec }) {
      this._spec = { chunks: [], shared: [], arrows: [] };
    },

    setSpec(this: LinesLayer & { _spec: LineArtSpec; _redraw: () => void }, spec: LineArtSpec) {
      this._spec = spec;
      this._redraw();
    },

    onAdd(this: LinesLayer & {
      _map: import("leaflet").Map;
      _canvas: HTMLCanvasElement;
      _spec: LineArtSpec;
      _redraw: () => void;
    }, map: import("leaflet").Map) {
      this._map = map;
      this._canvas = L.DomUtil.create(
        "canvas",
        "leaflet-network-lines-canvas",
      ) as HTMLCanvasElement;
      const pane = map.getPane("overlayPane");
      if (pane) pane.appendChild(this._canvas);
      map.on("moveend zoomend resize viewreset", this._redraw, this);
      this._redraw();
    },

    onRemove(this: LinesLayer & {
      _map: import("leaflet").Map;
      _canvas: HTMLCanvasElement;
      _redraw: () => void;
    }, map: import("leaflet").Map) {
      map.off("moveend zoomend resize viewreset", this._redraw, this);
      this._canvas.remove();
    },

    _redraw(this: LinesLayer & {
      _map: import("leaflet").Map;
      _canvas: HTMLCanvasElement;
      _spec: LineArtSpec;
    }) {
      const map = this._map;
      if (!map || !this._canvas) return;
      const size = map.getSize();
      const topLeft = map.containerPointToLayerPoint([0, 0]);
      L.DomUtil.setPosition(this._canvas, topLeft);
      const width = size.x;
      const height = size.y;
      const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
      this._canvas.width = Math.floor(width * dpr);
      this._canvas.height = Math.floor(height * dpr);
      this._canvas.style.width = `${width}px`;
      this._canvas.style.height = `${height}px`;

      const ctx = this._canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      const bounds = map.getBounds().pad(0.12);
      for (const chunk of this._spec.chunks) {
        let inView = false;
        for (const pt of chunk.points) {
          if (bounds.contains(pt)) {
            inView = true;
            break;
          }
        }
        if (!inView) continue;
        ctx.strokeStyle = chunk.color;
        ctx.globalAlpha = 0.9;
        ctx.lineWidth = chunk.weight;
        ctx.beginPath();
        for (let i = 0; i < chunk.points.length; i++) {
          const p = map.latLngToLayerPoint(chunk.points[i]);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }

      for (const edge of this._spec.shared) {
        if (!segmentInBounds(map, edge.a, edge.b)) continue;
        const p1 = map.latLngToLayerPoint(edge.a);
        const p2 = map.latLngToLayerPoint(edge.b);
        const n = edge.routes.length;
        const dash = SHARED_DASH_PX;
        const gap = 3;
        const cycle = n * (dash + gap);
        ctx.globalAlpha = 0.95;
        ctx.lineWidth = 5;
        ctx.lineCap = "butt";
        for (let i = 0; i < n; i++) {
          ctx.strokeStyle = routeMapColor(edge.routes[i]);
          ctx.setLineDash([dash, cycle - dash]);
          ctx.lineDashOffset = -(i * (dash + gap));
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.lineCap = "round";
      }

      ctx.globalAlpha = 1;
      if (map.getZoom() >= ARROW_MIN_ZOOM) {
        for (const seg of this._spec.arrows) {
          drawArrowsAlongSegment(ctx, map, seg.a, seg.b, seg.color, Boolean(seg.reverse));
        }
      }
    },
  });
  return new Layer() as LinesLayer;
}

const layerByMap = new WeakMap<import("leaflet").Map, LinesLayer>();

export function syncNetworkRouteLines(
  L: typeof import("leaflet"),
  map: import("leaflet").Map,
  data: NetworkMapData,
  hidden: Set<string>,
): NetworkLineLayers {
  let layer = layerByMap.get(map);
  if (!layer) {
    layer = createLinesLayer(L);
    layer.addTo(map);
    layerByMap.set(map, layer);
  }
  layer.setSpec(buildSpec(data, hidden));
  return {
    root: layer,
    clear: () => {
      if (!layerByMap.has(map)) return;
      layer.remove();
      layerByMap.delete(map);
    },
  };
}
import {
  stopMarkersVisible,
  type NetworkStopCluster,
} from "./network-map-stop-clusters";
import type { NetworkMapData } from "./types";

const STOP_ACCENT = "#0039a6";
const STOP_HIT_RADIUS_PX = 16;
const PICKUP_RADIUS_PX = 3.5;
const DROPOFF_RADIUS_PX = 2.25;

export type NetworkStopLayers = {
  root: import("leaflet").Layer;
  refresh: () => void;
  clear: () => void;
};

type StopLayerState = {
  clusters: NetworkStopCluster[];
  hidden: Set<string>;
  data: NetworkMapData;
};

type StopsLayer = import("leaflet").Layer & {
  setState: (state: StopLayerState) => void;
};

function clusterRouteVisible(
  cluster: NetworkStopCluster,
  hidden: Set<string>,
): boolean {
  return cluster.routes.some((r) => !hidden.has(r));
}

function drawStopDot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dropOffOnly: boolean,
) {
  const r = dropOffOnly ? DROPOFF_RADIUS_PX : PICKUP_RADIUS_PX;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = STOP_ACCENT;
  ctx.lineWidth = dropOffOnly ? 1.25 : 1.5;
  ctx.stroke();
}

function findStopAtPoint(
  map: import("leaflet").Map,
  clusters: NetworkStopCluster[],
  hidden: Set<string>,
  clientX: number,
  clientY: number,
): NetworkStopCluster | null {
  const rect = map.getContainer().getBoundingClientRect();
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  let best: NetworkStopCluster | null = null;
  let bestDist = STOP_HIT_RADIUS_PX;
  for (const cluster of clusters) {
    if (!clusterRouteVisible(cluster, hidden)) continue;
    const pt = map.latLngToContainerPoint([cluster.lat, cluster.lon]);
    const d = Math.hypot(pt.x - x, pt.y - y);
    if (d <= bestDist) {
      bestDist = d;
      best = cluster;
    }
  }
  return best;
}

function createStopsLayer(
  L: typeof import("leaflet"),
  onPick: (cluster: NetworkStopCluster) => void,
): StopsLayer {
  const Layer = L.Layer.extend({
    initialize(this: StopsLayer & { _state: StopLayerState }) {
      this._state = {
        clusters: [],
        hidden: new Set(),
        data: { routes: {}, shapes: {}, stops: {}, builtAt: "" },
      };
    },

    setState(this: StopsLayer & { _state: StopLayerState; _redraw: () => void }, state: StopLayerState) {
      this._state = state;
      this._redraw();
    },

    onAdd(
      this: StopsLayer & {
        _map: import("leaflet").Map;
        _canvas: HTMLCanvasElement;
        _state: StopLayerState;
        _redraw: () => void;
        _onPointer: (e: Event) => void;
      },
      map: import("leaflet").Map,
    ) {
      this._map = map;
      this._canvas = L.DomUtil.create(
        "canvas",
        "leaflet-network-stops-canvas",
      ) as HTMLCanvasElement;
      const pane = map.getPane("overlayPane");
      if (pane) pane.appendChild(this._canvas);
      this._onPointer = (e: Event) => {
        if (e instanceof MouseEvent && e.button !== 0) return;
        const show = stopMarkersVisible(
          map.getZoom(),
          Object.keys(this._state.data.routes).length,
          this._state.hidden.size,
        );
        if (!show) return;
        const pe =
          e instanceof MouseEvent
            ? e
            : ("clientX" in e
                ? (e as MouseEvent)
                : null);
        if (!pe) return;
        const hit = findStopAtPoint(
          map,
          this._state.clusters,
          this._state.hidden,
          pe.clientX,
          pe.clientY,
        );
        if (!hit) return;
        L.DomEvent.stop(e);
        onPick(hit);
      };
      L.DomEvent.on(this._canvas, "click", this._onPointer);
      map.on("moveend zoomend resize viewreset", this._redraw, this);
      this._redraw();
    },

    onRemove(
      this: StopsLayer & {
        _map: import("leaflet").Map;
        _canvas: HTMLCanvasElement;
        _redraw: () => void;
        _onPointer: (e: Event) => void;
      },
      map: import("leaflet").Map,
    ) {
      map.off("moveend zoomend resize viewreset", this._redraw, this);
      L.DomEvent.off(this._canvas, "click", this._onPointer);
      this._canvas.remove();
    },

    _redraw(
      this: StopsLayer & {
        _map: import("leaflet").Map;
        _canvas: HTMLCanvasElement;
        _state: StopLayerState;
      },
    ) {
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

      const show = stopMarkersVisible(
        map.getZoom(),
        Object.keys(this._state.data.routes).length,
        this._state.hidden.size,
      );
      if (!show) return;

      const bounds = map.getBounds().pad(0.05);
      for (const cluster of this._state.clusters) {
        if (!clusterRouteVisible(cluster, this._state.hidden)) continue;
        if (!bounds.contains([cluster.lat, cluster.lon])) continue;
        const p = map.latLngToLayerPoint([cluster.lat, cluster.lon]);
        drawStopDot(
          ctx,
          p.x - topLeft.x,
          p.y - topLeft.y,
          cluster.dropOffOnly,
        );
      }
    },
  });
  return new Layer() as StopsLayer;
}

const layerByMap = new WeakMap<import("leaflet").Map, StopsLayer>();

export function syncNetworkStopDots(
  L: typeof import("leaflet"),
  map: import("leaflet").Map,
  clusters: NetworkStopCluster[],
  data: NetworkMapData,
  hidden: Set<string>,
  onPick: (cluster: NetworkStopCluster) => void,
): NetworkStopLayers {
  let layer = layerByMap.get(map);
  if (!layer) {
    layer = createStopsLayer(L, onPick);
    layer.addTo(map);
    layerByMap.set(map, layer);
  }
  const state: StopLayerState = { clusters, hidden, data };
  layer.setState(state);
  return {
    root: layer,
    refresh: () => layer.setState(state),
    clear: () => {
      if (!layerByMap.has(map)) return;
      layer.remove();
      layerByMap.delete(map);
    },
  };
}
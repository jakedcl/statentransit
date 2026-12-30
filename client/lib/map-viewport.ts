import type { PaddingOptions } from "maplibre-gl";
import type { RouteDirectionShapes } from "./bus-route-bearing";
import { boundsForRouteShapes, networkMapMaxBoundsLngLat } from "./network-map-maplibre";
import { NETWORK_MAP_INITIAL_BOUNDS, NETWORK_MAP_MIN_ZOOM } from "@config/network-map";
import type { Map as MlMap } from "maplibre-gl";
import { DESKTOP_QUERY } from "../shell/BottomSheet";

/** Screen-space rectangle (CSS pixels, viewport coords). */
export type ScreenRect = {
  top: number;
  left: number;
  right: number;
  bottom: number;
};

const EDGE_EPS_PX = 2;

export function addPaddingMargin(
  padding: Required<PaddingOptions>,
  margin: number,
): Required<PaddingOptions> {
  return {
    top: padding.top + margin,
    right: padding.right + margin,
    bottom: padding.bottom + margin,
    left: padding.left + margin,
  };
}

/**
 * How much of the map container each overlay occludes from each edge.
 * Any obstacle that overlaps the map rect contributes on edges it covers.
 */
export function paddingFromObstacles(
  map: ScreenRect,
  obstacles: readonly ScreenRect[],
): Required<PaddingOptions> {
  let top = 0;
  let right = 0;
  let bottom = 0;
  let left = 0;

  for (const o of obstacles) {
    if (o.right <= map.left || o.left >= map.right || o.bottom <= map.top || o.top >= map.bottom) {
      continue;
    }

    const anchoredTop =
      o.top <= map.top + EDGE_EPS_PX && o.bottom < map.bottom - EDGE_EPS_PX;
    const anchoredBottom =
      o.bottom >= map.bottom - EDGE_EPS_PX && o.top > map.top + EDGE_EPS_PX;
    const anchoredLeft =
      o.left <= map.left + EDGE_EPS_PX && o.right < map.right - EDGE_EPS_PX;
    const anchoredRight =
      o.right >= map.right - EDGE_EPS_PX && o.left > map.left + EDGE_EPS_PX;

    if (anchoredTop) {
      top = Math.max(top, Math.min(o.bottom, map.bottom) - map.top);
    }
    if (anchoredBottom) {
      bottom = Math.max(bottom, map.bottom - Math.max(o.top, map.top));
    }
    if (anchoredLeft) {
      left = Math.max(left, Math.min(o.right, map.right) - map.left);
    }
    if (anchoredRight) {
      right = Math.max(right, map.right - Math.max(o.left, map.left));
    }

    // Layers popover: below the bar, not edge-to-edge on the bottom.
    if (
      o.top > map.top + EDGE_EPS_PX &&
      o.bottom < map.bottom - EDGE_EPS_PX
    ) {
      const overlapX = Math.min(o.right, map.right) - Math.max(o.left, map.left);
      if (overlapX > 24) {
        top = Math.max(top, Math.min(o.bottom, map.bottom) - map.top);
      }
    }
  }

  return {
    top: Math.max(0, Math.round(top)),
    right: Math.max(0, Math.round(right)),
    bottom: Math.max(0, Math.round(bottom)),
    left: Math.max(0, Math.round(left)),
  };
}

const SHELL_OBSTACLE_SELECTORS = [
  ".floating-bar",
  "#layers-panel",
  "#map-filter-bar",
  "[data-map-controls]",
].join(",");

function rectOf(el: Element): ScreenRect | null {
  if (!(el instanceof HTMLElement)) return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  return { top: r.top, left: r.left, right: r.right, bottom: r.bottom };
}

/** Measure live overlays that sit above the map in the shell layout. */
export function measureMapObstacles(mapHost: HTMLElement): ScreenRect[] {
  const shell = mapHost.closest<HTMLElement>(".shell");
  if (!shell) return [];

  const obstacles: ScreenRect[] = [];
  for (const el of shell.querySelectorAll(SHELL_OBSTACLE_SELECTORS)) {
    const r = rectOf(el);
    if (r) obstacles.push(r);
  }
  return obstacles;
}

const LEGACY_TOP_PAD_PX = 64;
const MAX_BOTTOM_PAD_SHARE = 0.6;
/** ESRI raster labels bleed under the desktop sidebar without extra camera inset. */
const DESKTOP_LABEL_COLLISION_PAD_PX = 36;

/** Extra camera inset on desktop (map canvas is already right of the sidebar). */
export const DESKTOP_SIDEBAR_MAP_LEFT_PAD_PX = DESKTOP_LABEL_COLLISION_PAD_PX;

const ATTRIBUTION_SELECTORS = ".maplibregl-ctrl-bottom-right, .maplibregl-ctrl-bottom-left";

/** Mobile: inset from map bottom to the top of the sheet and the attribution strip above it. */
function mobileBottomMapInset(mapHost: HTMLElement, map: ScreenRect): number {
  const shell = mapHost.closest<HTMLElement>(".shell");
  if (!shell) return 0;

  let bottom = 0;
  // Mid-spring, measure where the sheet will land; the chrome above it moves in step.
  let travel = 0;
  const sheet = shell.querySelector<HTMLElement>(".sheet");
  if (sheet) {
    const r = sheet.getBoundingClientRect();
    const target = Number(sheet.dataset.targetHeight);
    const top = target > 0 ? shell.getBoundingClientRect().bottom - target : r.top;
    travel = top - r.top;
    if (top < map.bottom) {
      bottom = Math.max(bottom, map.bottom - top);
    }
  }
  const filterBar = shell.querySelector("#map-filter-bar");
  if (filterBar instanceof HTMLElement && filterBar.offsetParent !== null) {
    const r = filterBar.getBoundingClientRect();
    if (r.top + travel < map.bottom && r.bottom + travel > map.top) {
      bottom = Math.max(bottom, map.bottom - (r.top + travel));
    }
  }
  if (bottom > 0) return Math.round(bottom);

  const sheetH = parseFloat(getComputedStyle(shell).getPropertyValue("--sheet-h")) || 0;
  const mapH = mapHost.clientHeight || map.bottom - map.top;
  return Math.min(sheetH, Math.round(mapH * MAX_BOTTOM_PAD_SHARE));
}

export function readMapPadding(mapHost: HTMLElement): Required<PaddingOptions> {
  const map = mapHost.getBoundingClientRect();
  const measured = paddingFromObstacles(
    {
      top: map.top,
      left: map.left,
      right: map.right,
      bottom: map.bottom,
    },
    measureMapObstacles(mapHost),
  );
  const shell = mapHost.closest<HTMLElement>(".shell");
  const layersOpen = Boolean(shell?.querySelector("#layers-panel"));
  const embedShell = Boolean(shell?.classList.contains("shell--embed"));
  const desktop =
    embedShell ||
    (typeof window !== "undefined" && window.matchMedia(DESKTOP_QUERY).matches);
  const padding: Required<PaddingOptions> = {
    top: layersOpen ? measured.top : Math.min(measured.top, LEGACY_TOP_PAD_PX),
    right: measured.right,
    bottom: desktop ? 0 : mobileBottomMapInset(mapHost, {
      top: map.top,
      left: map.left,
      right: map.right,
      bottom: map.bottom,
    }),
    left: measured.left,
  };
  if (desktop) {
    const sheet = shell?.querySelector(".sheet");
    if (sheet?.getAttribute("data-snap") === "sidebar") {
      padding.left = Math.max(padding.left, DESKTOP_SIDEBAR_MAP_LEFT_PAD_PX);
    }
  }
  return padding;
}

export type MapCamera = {
  getPadding: () => Required<PaddingOptions>;
  syncPadding: () => Required<PaddingOptions>;
  jumpTo: (options: { center: [number, number]; zoom?: number }) => void;
  easeTo: (options: {
    center?: [number, number];
    zoom?: number;
    duration?: number;
    /** Animate to newly measured padding without changing center/zoom. */
    paddingOnly?: boolean;
  }) => void;
  fitBounds: (
    bounds: [[number, number], [number, number]],
    options?: {
      maxZoom?: number;
      duration?: number;
      margin?: number;
      /** Allow zoom/pan outside maxBounds so long routes fit in padded viewports. */
      relaxMaxBounds?: boolean;
    },
  ) => void;
  fitNetwork: (options?: { maxZoom?: number; margin?: number }) => void;
  fitLocalArea: (
    lat: number,
    lon: number,
    radiusMiles: number,
    options?: { maxZoom?: number; margin?: number },
  ) => void;
  fitRoute: (
    routeId: string,
    shapes: RouteDirectionShapes | undefined,
    options?: { maxZoom?: number; duration?: number; margin?: number },
  ) => boolean;
};

function readPadding(map: MlMap): Required<PaddingOptions> {
  const { top = 0, right = 0, bottom = 0, left = 0 } = map.getPadding();
  return { top, right, bottom, left };
}

/** After a corridor fit, keep riders from zooming out into an empty map. */
export function clampNetworkMinZoom(map: MlMap): void {
  const fitZoom = map.getZoom();
  map.setMinZoom(Math.max(NETWORK_MAP_MIN_ZOOM, fitZoom - 0.4));
}

export function boundsLngLatAroundPoint(
  lat: number,
  lon: number,
  radiusMiles: number,
): [[number, number], [number, number]] {
  const dLat = radiusMiles / 69;
  const dLon = radiusMiles / (69 * Math.cos((lat * Math.PI) / 180));
  return [
    [lon - dLon, lat - dLat],
    [lon + dLon, lat + dLat],
  ];
}

export function createMapCamera(map: MlMap, mapHost: HTMLElement): MapCamera {
  let padding = readMapPadding(mapHost);

  const applyPadding = (next: Required<PaddingOptions>) => {
    padding = next;
    map.setPadding(next);
  };

  const refresh = (): Required<PaddingOptions> => {
    const next = readMapPadding(mapHost);
    if (paddingEqual(padding, next) && paddingEqual(readPadding(map), next)) return next;
    applyPadding(next);
    return next;
  };

  return {
    getPadding: () => padding,
    syncPadding: refresh,
    jumpTo({ center, zoom }) {
      refresh();
      map.jumpTo({ center, zoom });
    },
    easeTo({ center, zoom, duration, paddingOnly }) {
      const next = readMapPadding(mapHost);
      padding = next;
      if (paddingOnly) {
        if (paddingEqual(readPadding(map), next)) return;
        map.easeTo({ padding: next, duration: duration ?? 0 });
        return;
      }
      // Padding travels with the camera; setting it first would jump the map, then ease it.
      map.easeTo({
        padding: next,
        ...(center ? { center } : {}),
        ...(zoom !== undefined ? { zoom } : {}),
        duration: duration ?? 0,
      });
    },
    fitBounds(bounds, options = {}) {
      const base = readMapPadding(mapHost);
      padding = base;
      const margin = options.margin ?? 0;
      const savedMinZoom = options.relaxMaxBounds ? map.getMinZoom() : null;
      if (options.relaxMaxBounds) {
        map.setMaxBounds(null);
        map.setMinZoom(0);
      }
      // Keep the route center stable when the shell reapplies its padding after layout.
      map.setPadding(options.relaxMaxBounds ? base : { top: 0, right: 0, bottom: 0, left: 0 });
      map.fitBounds(bounds, {
        padding: options.relaxMaxBounds ? margin : addPaddingMargin(base, margin),
        maxZoom: options.maxZoom,
        duration: options.duration ?? 0,
      });
      if (options.relaxMaxBounds && savedMinZoom != null) {
        map.setMinZoom(savedMinZoom);
      }
    },
    fitNetwork(options = {}) {
      map.setMaxBounds(networkMapMaxBoundsLngLat());
      const [[latMin, lonMin], [latMax, lonMax]] = NETWORK_MAP_INITIAL_BOUNDS;
      this.fitBounds(
        [
          [lonMin, latMin],
          [lonMax, latMax],
        ],
        { margin: options.margin ?? 8, maxZoom: options.maxZoom ?? 13.5 },
      );
      clampNetworkMinZoom(map);
    },
    fitLocalArea(lat, lon, radiusMiles, options = {}) {
      map.setMaxBounds(networkMapMaxBoundsLngLat());
      this.fitBounds(boundsLngLatAroundPoint(lat, lon, radiusMiles), {
        margin: options.margin ?? 16,
        maxZoom: options.maxZoom ?? 14,
      });
      clampNetworkMinZoom(map);
    },
    fitRoute(routeId, shapes, options = {}) {
      const box = boundsForRouteShapes(routeId, shapes);
      if (!box) return false;
      const desktop =
        typeof window !== "undefined" && window.matchMedia(DESKTOP_QUERY).matches;
      this.fitBounds(box, {
        margin: options.margin ?? 24,
        maxZoom: options.maxZoom ?? (desktop ? 14 : 12),
        duration: options.duration ?? 0,
        relaxMaxBounds: true,
      });
      return true;
    },
  };
}

const VIEWPORT_OBSERVE_SELECTORS = [
  ".shell .sheet",
  ".shell .floating-bar",
  ".shell .map-controls",
  "#layers-panel",
  "#map-filter-bar",
].join(",");

function paddingEqual(
  a: Required<PaddingOptions>,
  b: Required<PaddingOptions>,
): boolean {
  return a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left;
}

/** ResizeObserver + callback when measured padding changes. Returns disconnect. */
export function observeMapViewport(
  mapHost: HTMLElement,
  onChange: (padding: Required<PaddingOptions>) => void,
): () => void {
  const shell = mapHost.closest<HTMLElement>(".shell");
  const targets = new Set<Element>();
  if (shell) {
    for (const el of shell.querySelectorAll(VIEWPORT_OBSERVE_SELECTORS)) {
      targets.add(el);
    }
  }
  for (const el of mapHost.querySelectorAll(ATTRIBUTION_SELECTORS)) {
    targets.add(el);
  }

  let frame = 0;
  let last = readMapPadding(mapHost);
  const emit = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const next = readMapPadding(mapHost);
      if (paddingEqual(last, next)) return;
      last = next;
      onChange(next);
    });
  };

  const ro = new ResizeObserver(emit);
  for (const el of targets) ro.observe(el);

  emit();

  return () => {
    cancelAnimationFrame(frame);
    ro.disconnect();
  };
}

/** Only adjust a route overview if its buses fall outside the unobstructed map. */
export function frameRouteBuses(
  map: MlMap,
  host: HTMLElement,
  buses: readonly { lat: number; lon: number }[],
): void {
  if (!buses.length) return;
  const rect = host.getBoundingClientRect();
  const shell = host.closest(".shell");
  const controls = shell?.querySelector("[data-map-controls]")?.getBoundingClientRect();
  const bar = shell?.querySelector("#map-filter-bar")?.getBoundingClientRect();
  const base = readMapPadding(host);
  const pad = { ...base };
  if (controls?.width) pad.right = Math.max(pad.right, rect.right - controls.left);
  if (bar?.height) pad.bottom = Math.max(pad.bottom, rect.bottom - bar.top);
  const safe = addPaddingMargin(pad, 28);
  map.setPadding(base);
  if (rect.width <= safe.left + safe.right || rect.height <= safe.top + safe.bottom) return;
  if (buses.every(({ lon, lat }) => {
    const { x, y } = map.project([lon, lat]);
    return x >= safe.left && x <= rect.width - safe.right &&
      y >= safe.top && y <= rect.height - safe.bottom;
  })) return;

  const xs = buses.map((v) => v.lon);
  const ys = buses.map((v) => v.lat);
  const bounds: [[number, number], [number, number]] = [
    [Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)],
  ];
  // The shell keeps base padding on the map after a resize. Passing it again
  // to fitBounds would move the center twice when that padding is restored.
  const extra = { ...safe };
  for (const edge of ["top", "bottom", "left", "right"] as const) extra[edge] -= base[edge];
  map.fitBounds(bounds, { padding: extra, maxZoom: map.getZoom(), duration: 0 });
}

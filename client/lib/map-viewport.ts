import type { PaddingOptions } from "maplibre-gl";
import type { RouteDirectionShapes } from "./bus-route-bearing";
import { boundsForRouteShapes, networkMapMaxBoundsLngLat } from "./network-map-maplibre";
import { NETWORK_MAP_INITIAL_BOUNDS, NETWORK_MAP_MIN_ZOOM } from "@config/network-map";
import type { Map as MlMap } from "maplibre-gl";
import { DESKTOP_QUERY } from "../shell/BottomSheet";
import type { CameraPose } from "./map-camera-memory";
import { projectedPointIsComfortable } from "./map-point-visible";
import { reduceMotionPreferred } from "./motion";

export const CAMERA_EASE_MS = 350;

export function prefersReducedMotion(): boolean {
  return reduceMotionPreferred();
}

export function cameraEaseMs(): number {
  return prefersReducedMotion() ? 0 : CAMERA_EASE_MS;
}

/** Extra inset around a fitted trip, matching the old overlay margin. */
export const TRIP_FIT_MARGIN_PX = 24;
/** Closest a trip fit may zoom in. */
export const TRIP_FIT_MAX_ZOOM = 15;

/**
 * fitBounds padding for a trip. Camera padding already reserves the sheet, bar
 * and controls, so the fit only adds this margin.
 */
export function tripFitPadding(margin = TRIP_FIT_MARGIN_PX): Required<PaddingOptions> {
  return { top: margin, right: margin, bottom: margin, left: margin };
}

/**
 * After a trip fit, keep the rider from zooming out into an empty map without
 * snapping up to a home-view minimum that is tighter than the fitted trip.
 */
export function tripMinZoomAfterFit(savedMinZoom: number, fittedZoom: number): number {
  return Math.min(savedMinZoom, fittedZoom);
}

export function readCameraPose(map: MlMap): CameraPose {
  const c = map.getCenter();
  return {
    lng: c.lng,
    lat: c.lat,
    zoom: map.getZoom(),
    bearing: map.getBearing(),
    pitch: map.getPitch(),
  };
}

export function pointIsComfortablyVisible(
  map: MlMap,
  host: HTMLElement,
  lon: number,
  lat: number,
  margin = 28,
): boolean {
  const pad = readMapPadding(host);
  const { x, y } = map.project([lon, lat]);
  return projectedPointIsComfortable(
    { x, y },
    { width: host.clientWidth, height: host.clientHeight },
    pad,
    margin,
  );
}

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
  const mapRect = mapHost.getBoundingClientRect();
  for (const el of shell.querySelectorAll(SHELL_OBSTACLE_SELECTORS)) {
    const r = rectOf(el);
    if (!r) continue;
    // The control column sits inset from the edge; reserve through the map edge so a
    // fitted route or bus does not land under those buttons.
    if (el.matches("[data-map-controls]") && r.left > mapRect.left + mapRect.width / 2) {
      obstacles.push({ ...r, right: Math.max(r.right, mapRect.right) });
    } else {
      obstacles.push(r);
    }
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

/** Least map height to leave between the pick card and the sheet, so the dot always has room. */
const PICK_MIN_MAP_PX = 64;

/** Mobile: bottom edge of the "Pick another spot" card, so the dot is centered below it. */
function mobilePickCardInset(map: ScreenRect, bottomInset: number): number {
  // Portaled to <body>, so it is not inside the shell.
  const card = document.querySelector(".locate-dock__float--pick-mobile .locate-custom");
  if (!card) return 0;
  const room = map.bottom - map.top - bottomInset - PICK_MIN_MAP_PX;
  return Math.max(0, Math.round(Math.min(card.getBoundingClientRect().bottom - map.top, room)));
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
  if (!desktop) padding.top = Math.max(padding.top, mobilePickCardInset(map, padding.bottom));
  if (desktop) {
    const sheet = shell?.querySelector(".sheet");
    if (sheet?.getAttribute("data-snap") === "sidebar") {
      padding.left = Math.max(padding.left, DESKTOP_SIDEBAR_MAP_LEFT_PAD_PX);
    }
  }
  return padding;
}

/**
 * Pan limits after a fit that had to leave the usual ones: those plus what is on screen now,
 * with half a screen to spare so the sheet can still move the center.
 */
export function panBoundsAroundView(
  usual: [[number, number], [number, number]],
  view: [[number, number], [number, number]],
): [[number, number], [number, number]] {
  const [[west, south], [east, north]] = view;
  const lon = (east - west) / 2;
  const lat = (north - south) / 2;
  return [
    [Math.min(usual[0][0], west - lon), Math.min(usual[0][1], south - lat)],
    [Math.max(usual[1][0], east + lon), Math.max(usual[1][1], north + lat)],
  ];
}

export type MapCamera = {
  /** Back to the usual pan limits, after a route or trip fit widened them. */
  limitPan: () => void;
  getPadding: () => Required<PaddingOptions>;
  syncPadding: () => Required<PaddingOptions>;
  readPose: () => CameraPose;
  restorePose: (pose: CameraPose, duration?: number) => void;
  /** Pan just enough to keep a point in the visible map. No-op if it already is. */
  framePoint: (
    lon: number,
    lat: number,
    options?: { minZoom?: number; duration?: number },
  ) => boolean;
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
  /** Frame a planned trip once. Leaves map padding equal to `readMapPadding(host)`. */
  fitTrip: (
    bounds: [[number, number], [number, number]],
    options?: { maxZoom?: number; duration?: number; margin?: number },
  ) => void;
  /** Pan or zoom just enough to keep route buses in the unobscured map. No-op if they already are. */
  frameRouteBuses: (buses: readonly { lat: number; lon: number }[]) => boolean;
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

  const noteMove = () => {
    const n = Number(mapHost.dataset.cameraAnim ?? "0") + 1;
    mapHost.dataset.cameraAnim = String(n);
  };

  // Only the latest fit may set the limits: stopping an old one fires its moveend too.
  let panLimit = 0;
  const limitPanAfterFit = (limit: number, duration: number) => {
    const apply = () => {
      if (limit !== panLimit) return;
      const [[west, south], [east, north]] = map.getBounds().toArray() as [
        [number, number],
        [number, number],
      ];
      map.setMaxBounds(
        panBoundsAroundView(networkMapMaxBoundsLngLat(), [[west, south], [east, north]]),
      );
    };
    if (duration <= 0) apply();
    else map.once("moveend", apply);
  };

  return {
    limitPan() {
      panLimit += 1;
      map.setMaxBounds(networkMapMaxBoundsLngLat());
    },
    getPadding: () => padding,
    syncPadding: refresh,
    readPose: () => readCameraPose(map),
    restorePose(pose, duration) {
      refresh();
      map.stop();
      const ms = duration ?? cameraEaseMs();
      noteMove();
      if (ms <= 0) {
        map.jumpTo({
          center: [pose.lng, pose.lat],
          zoom: pose.zoom,
          bearing: pose.bearing,
          pitch: pose.pitch,
        });
        return;
      }
      map.easeTo({
        center: [pose.lng, pose.lat],
        zoom: pose.zoom,
        bearing: pose.bearing,
        pitch: pose.pitch,
        padding,
        duration: ms,
      });
    },
    framePoint(lon, lat, options = {}) {
      refresh();
      if (pointIsComfortablyVisible(map, mapHost, lon, lat)) return false;
      const zoom = Math.max(map.getZoom(), options.minZoom ?? map.getZoom());
      const ms = options.duration ?? cameraEaseMs();
      noteMove();
      map.stop();
      if (ms <= 0) {
        map.jumpTo({ center: [lon, lat], zoom });
        return true;
      }
      map.easeTo({
        center: [lon, lat],
        zoom,
        padding,
        duration: ms,
      });
      return true;
    },
    jumpTo({ center, zoom }) {
      refresh();
      noteMove();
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
      noteMove();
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
      const limit = ++panLimit;
      if (options.relaxMaxBounds) {
        map.setMaxBounds(null);
        map.setMinZoom(0);
      }
      noteMove();
      map.stop();
      // Keep the route center stable when the shell reapplies its padding after layout.
      map.setPadding(options.relaxMaxBounds ? base : { top: 0, right: 0, bottom: 0, left: 0 });
      map.fitBounds(bounds, {
        // Route fits relax max bounds and already apply sheet padding on the camera.
        // Camera padding shifts the center by half the inset, so the fit reserves the
        // other half of the control column and a northern terminal stays clear of it.
        padding: options.relaxMaxBounds
          ? {
              top: margin,
              right: margin + Math.ceil(base.right / 2),
              bottom: margin,
              left: margin,
            }
          : addPaddingMargin(base, margin),
        maxZoom: options.maxZoom,
        duration: options.duration ?? 0,
      });
      if (options.relaxMaxBounds && savedMinZoom != null) {
        map.setMinZoom(savedMinZoom);
        limitPanAfterFit(limit, options.duration ?? 0);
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
    fitTrip(bounds, options = {}) {
      const base = readMapPadding(mapHost);
      padding = base;
      const margin = options.margin ?? TRIP_FIT_MARGIN_PX;
      const savedMinZoom = map.getMinZoom();
      const limit = ++panLimit;
      map.setMaxBounds(null);
      map.setMinZoom(0);
      // Keep camera padding on the measured insets so a later syncPadding() is a no-op
      // and project() matches the visible map the sheet leaves uncovered.
      map.setPadding(base);
      noteMove();
      map.stop();
      const ms = options.duration ?? cameraEaseMs();
      map.fitBounds(bounds, {
        padding: tripFitPadding(margin),
        maxZoom: options.maxZoom ?? TRIP_FIT_MAX_ZOOM,
        duration: ms,
      });
      const restoreFloor = () => {
        map.setMinZoom(tripMinZoomAfterFit(savedMinZoom, map.getZoom()));
      };
      if (ms <= 0) restoreFloor();
      else map.once("moveend", restoreFloor);
      limitPanAfterFit(limit, ms);
    },
    frameRouteBuses(buses) {
      if (!buses.length) return false;
      const rect = mapHost.getBoundingClientRect();
      const shell = mapHost.closest(".shell");
      const controls = shell?.querySelector("[data-map-controls]")?.getBoundingClientRect();
      const bar = shell?.querySelector("#map-filter-bar")?.getBoundingClientRect();
      const base = readMapPadding(mapHost);
      padding = base;
      const pad = { ...base };
      if (controls?.width) pad.right = Math.max(pad.right, rect.right - controls.left);
      if (bar?.height) {
        // Above the sheet on phones, in the top corner on desktop.
        if (bar.top - rect.top < rect.height / 4) pad.top = Math.max(pad.top, bar.bottom - rect.top);
        else pad.bottom = Math.max(pad.bottom, rect.bottom - bar.top);
      }
      const safe = addPaddingMargin(pad, 28);
      map.setPadding(base);
      if (rect.width <= safe.left + safe.right || rect.height <= safe.top + safe.bottom) {
        return false;
      }
      if (
        buses.every(({ lon, lat }) => {
          const { x, y } = map.project([lon, lat]);
          return (
            x >= safe.left &&
            x <= rect.width - safe.right &&
            y >= safe.top &&
            y <= rect.height - safe.bottom
          );
        })
      ) {
        return false;
      }

      const xs = buses.map((v) => v.lon);
      const ys = buses.map((v) => v.lat);
      const bounds: [[number, number], [number, number]] = [
        [Math.min(...xs), Math.min(...ys)],
        [Math.max(...xs), Math.max(...ys)],
      ];
      // The shell keeps base padding on the map after a resize. Passing it again
      // to fitBounds would move the center twice when that padding is restored.
      const extra = { ...safe };
      for (const edge of ["top", "bottom", "left", "right"] as const) extra[edge] -= base[edge];
      noteMove();
      map.stop();
      map.fitBounds(bounds, { padding: extra, maxZoom: map.getZoom(), duration: 0 });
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

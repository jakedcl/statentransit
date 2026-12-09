/** Worker copy: routes + stops only; full shapes live in gtfs-network-map.json (build tooling). */
import { sortSimRouteShortNames } from "../../config/scope";
import data from "../data/gtfs-network-map.worker.json";
import { networkMapLinesData } from "./network-map-lines-data";

export type NetworkMapDirection = {
  directionId: number;
  shapeRef: string | null;
  stopIds: string[];
};

export type NetworkMapRoute = {
  directions: NetworkMapDirection[];
};

/** Stop catalog values: [name, lat, lon] or [name, lat, lon, flags] (1 = drop-off only). */
export type NetworkMapStopEntry =
  | [string, number, number]
  | [string, number, number, number];

export type NetworkMapData = {
  builtAt: string;
  sourceUrl: string;
  routeCount: number;
  /** Absent in the Worker bundle; present in gtfs-network-map.json. */
  shapes?: Record<string, [number, number][]>;
  stops: Record<string, NetworkMapStopEntry>;
  routes: Record<string, NetworkMapRoute>;
  /** Undrawn segment indices per shape (i = segment i→i+1), e.g. bus-terminal breaks. */
  shapeGaps?: Record<string, number[]>;
  geometry?: {
    source: string;
    dataset?: string;
    fetchedAt?: string;
    unmatched?: number;
    gtfsShapeFallback?: number;
  };
  shapesRaw?: Record<string, [number, number][]>;
};

export function networkMapRouteList(data: NetworkMapData): string[] {
  return sortSimRouteShortNames(Object.keys(data.routes));
}

export const networkMapData = data as unknown as NetworkMapData;

/** Mobile map shell: routes + stops only (geometry served from /api/network/lines). */
export const networkMapPublicData = {
  builtAt: networkMapData.builtAt,
  routeCount: networkMapData.routeCount,
  routes: networkMapData.routes,
  stops: networkMapData.stops,
  linesEtag: networkMapLinesData.etag,
  geometry: networkMapData.geometry,
};
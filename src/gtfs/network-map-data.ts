import data from "../data/gtfs-network-map.json";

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
  shapes: Record<string, [number, number][]>;
  stops: Record<string, NetworkMapStopEntry>;
  routes: Record<string, NetworkMapRoute>;
  multiEdges?: Array<[string, string[]]>;
  multiEdgeDirs?: Record<string, Record<string, 1 | -1>>;
  osrm?: { matched: number; fallback: number; cached: number; refresh?: boolean };
};

export function networkMapRouteList(data: NetworkMapData): string[] {
  return Object.keys(data.routes).sort();
}

export const networkMapData = data as unknown as NetworkMapData;
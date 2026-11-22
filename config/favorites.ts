/** Jake’s commute defaults for v1. The API stays generic; only the UI seeds from here. */

export type CommuteDirection = "to_city" | "from_city";

export const COMMUTE_DIRECTION_STORAGE_KEY = "statentransit.commuteDirection";

/** Staten Island GTFS direction_id for each commute leg. */
export const GTFS_DIRECTION_ID: Record<CommuteDirection, 0 | 1> = {
  to_city: 0,
  from_city: 1,
};

export function defaultCommuteDirection(now: Date = new Date()): CommuteDirection {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      hour: "numeric",
      hour12: false,
    }).format(now),
  );
  return hour < 13 ? "to_city" : "from_city";
}

export interface StopFavorite {
  stopId: string;
  label: string;
  subtitle: string;
  /** Express SIM rows to surface when schedule says running but live feed is empty */
  expressRoutes?: string[];
  /** Prefer express (SIM/BM/X) rows before locals; optional toggle for S* locals */
  showLocalToggle?: boolean;
}

export const DEFAULT_STOP_FAVORITES: StopFavorite[] = [
  {
    stopId: "200535",
    label: "Victory Blvd / Mountainview Ave",
    subtitle: "Toward Manhattan · SIM3, SIM3C, SIM34 + locals",
    expressRoutes: ["SIM3", "SIM3C", "SIM34"],
    showLocalToggle: true,
  },
  {
    stopId: "203614",
    label: "Schmidts Ln / Slosson Av",
    subtitle: "Toward Manhattan · SIM31, SIM32, SIM33, SIM33C",
    expressRoutes: ["SIM31", "SIM33", "SIM33C"],
  },
];

/** Default Manhattan pickup stops toward Staten Island (edit here). */
export const MANHATTAN_ROUTE_STOPS: Record<
  RouteShortcut,
  { stopId: string; label: string }
> = {
  SIM3: { stopId: "404942", label: "E 23 St / Broadway" },
  SIM3C: { stopId: "400929", label: "6 Av / W 23 St" },
  SIM31: { stopId: "402130", label: "E 23 St / Broadway" },
  SIM33: { stopId: "404197", label: "Broadway / E 13 St" },
  SIM33C: { stopId: "404942", label: "E 23 St / Broadway" },
  SIM34: { stopId: "403311", label: "Broadway / W Houston St" },
  SIM35: { stopId: "401797", label: "Pearl St / Frankfort St" },
};

export const DEFAULT_ROUTE_SHORTCUTS = [
  "SIM3",
  "SIM3C",
  "SIM31",
  "SIM33",
  "SIM33C",
  "SIM34",
  "SIM35",
] as const;

export type RouteShortcut = (typeof DEFAULT_ROUTE_SHORTCUTS)[number];

export function buildFromCityStopFavorites(): StopFavorite[] {
  const byStop = new Map<string, { label: string; routes: string[] }>();
  for (const route of DEFAULT_ROUTE_SHORTCUTS) {
    const manhattan = MANHATTAN_ROUTE_STOPS[route];
    const row = byStop.get(manhattan.stopId) ?? {
      label: manhattan.label,
      routes: [],
    };
    row.routes.push(route);
    byStop.set(manhattan.stopId, row);
  }
  return [...byStop.entries()].map(([stopId, { label, routes }]) => ({
    stopId,
    label,
    subtitle: `Toward Staten Island · ${routes.join(", ")}`,
    expressRoutes: routes,
  }));
}

export function stopFavoritesForDirection(
  direction: CommuteDirection,
): StopFavorite[] {
  return direction === "to_city"
    ? DEFAULT_STOP_FAVORITES
    : buildFromCityStopFavorites();
}
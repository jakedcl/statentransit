/** Jake’s commute defaults for v1. The API stays generic; only the UI seeds from here. */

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
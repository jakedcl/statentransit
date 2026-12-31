import type { ComponentChildren } from "preact";
import { createContext } from "preact";
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from "preact/hooks";
import { isInSimServiceArea } from "@config/sim-service-area";
import { followLocation, type DirectionByLocation } from "@config/direction-location";
import type { TravelDirectionFilter } from "@config/travel-direction-filter";
import { ARRIVALS_NEAR_MILES } from "@config/arrivals";
import { DOWNTOWN_HUB } from "@config/downtown-hub.data";
import { defaultMapAgencyToggles } from "@config/agencies";
import type { Trip } from "@planner";
import type { DeviceGpsFix, GpsState } from "../lib/device-gps";
import type { CompactNetworkVehicle } from "../lib/types";
import { isEmbedSearch } from "../lib/embed-mode";
import {
  isCustomUserLocation,
  isHubUserLocation,
  readUserLocation,
  storedOutsideServiceArea,
} from "../lib/user-location";
import {
  persistMapAgencyToggle,
  readStoredMapAgencyToggles,
} from "../lib/map-toggles";

export type LatLon = { lat: number; lon: number };

export type DeviceGps = DeviceGpsFix;

/** A planned trip the map should draw. */
export type SceneTrip = {
  id: string;
  trip: Trip;
  start: LatLon & { label?: string };
  end: LatLon & { label?: string };
};

/** Where the map should go; a new object always re-targets the camera. */
export type SceneFocus = { lat: number; lon: number; zoom?: number };

/**
 * What the one map shows. Views write it, MapCanvas only reads it.
 * URLs stay the source of truth: views derive these fields from the route.
 */
export type SceneState = {
  /** Route short name drawn at full color (e.g. "SIM8"). */
  selectedRoute: string | null;
  /** Stop cluster key (`id` or `id+id`) or a plain stop id. */
  selectedStopKey: string | null;
  /** Vehicle id (see `vehicleKey`) shown as selected. */
  selectedBusId: string | null;
  trip: SceneTrip | null;
  /** Approaching buses for the open planned trip. PlanView writes this; the map reads it. */
  tripVehicles: CompactNetworkVehicle[] | null;
  focus: SceneFocus | null;
  layersOpen: boolean;
  /** Draw live buses (Layers panel toggle). Default true. */
  showBuses: boolean;
  /** Draw the Staten Island Ferry line and terminals. Default true; persisted. */
  showFerry: boolean;
  /** Draw NYC Ferry lines, landings, and live boats. Default false; persisted. */
  showNycFerry: boolean;
  /** NYC Ferry vehicle id shown as selected. */
  selectedFerryVehicleId: string | null;
  /** Show all route colors at full strength, even outside service hours. */
  showAllRouteColors: boolean;
  /** When true, only favorite routes keep full line colors on the map and SIM grid. */
  showFavoritesOnly: boolean;
  /** Map + nearby travel-direction filter. Starts from the rider's location (`followLocation`). */
  travelDirectionFilter: TravelDirectionFilter;
  /** Kept by the reducer for `followLocation`; nothing else writes it. */
  locationDirection: DirectionByLocation["locationDirection"];
  /**
   * Direction for the open page only; wins over the filter above, which stays untouched.
   * Set when one is picked on a line's page, or when the page itself is about one direction
   * (a one-way stop, a tapped bus, the Downtown hub). `null` = follow that filter.
   */
  pageDirection: TravelDirectionFilter | null;
  /**
   * Rider-picked SIM lines (`config/line-filter.ts`); empty = every line. Filters the map
   * and the Nearby list. Write it through `useLineFilter`.
   */
  lineFilter: string[];
  /** Route short names on the network map, set by MapCanvas once it loads (feeds the Layers panel). */
  networkRoutes: string[];
  /**
   * Routes that are running (live vehicle, or scheduled within the service window), set by
   * MapCanvas. `null` while unknown: lines are drawn normally, never grey.
   */
  activeRoutes: Set<string> | null;
  /** Keep the schedule separate from live vehicles so a past bus cannot keep a route active. */
  scheduledRoutes: {
    filter: TravelDirectionFilter;
    routes: string[];
    byDirection?: [string[], string[]];
  } | null;
  /** Latest `/api/vehicles` payload for the map (route sheet reuses this instead of per-route polls). */
  networkVehicles: CompactNetworkVehicle[] | null;
  networkVehiclesFetchedAt: string | null;
  /** Set when `/api/live/board` reports `operator_failed` (map status while arrivals may still load). */
  networkVehiclesFeedFailed: boolean;
  /** Home arrivals feed drives `/api/live/board` (map skips its own vehicle poll). */
  liveBoardPolling: boolean;
  /** `/?embed=1` portfolio showcase: full-color network map, no chrome, no deep links. */
  embedShowcase: boolean;
  /** Blue "you are here" dot. Owned by the shell (locate button); views leave it alone. */
  userLocation: LatLon | null;
  /** True when `userLocation` came from a saved custom pin, not GPS. */
  userLocationIsCustom: boolean;
  /** True when `userLocation` is the Downtown hub preset (also custom). */
  userLocationAtHub: boolean;
  /** True when Nearby is showing a hub/SI fallback because live GPS was outside the SIM area. */
  gpsOutsideServiceArea: boolean;
  /** Home banner asks to open the custom location picker (LocationMenuControl handles). */
  locateCustomPickerOpen: boolean;
  /** Nearby stops header label asks to open the location menu (LocationMenuControl handles). */
  locateMenuOpenRequest: boolean;
  /** Draggable pin while picking a custom location on the map. */
  locationPick: LatLon | null;
  /** Live device fix for the blue map dot (independent of a saved custom pin). */
  deviceGps: DeviceGps | null;
  /** Whether the GPS dot can be trusted. Setting `checking` asks the device again. */
  gpsState: GpsState;
  /**
   * Nearby arrivals search radius in miles (`null` = uncapped nearest list).
   * Drives the map ring via `arrivalsNearRadiusMeters`.
   */
  arrivalsNearMiles: number | null;
};

export const EMPTY_SCENE: SceneState = {
  selectedRoute: null,
  selectedStopKey: null,
  selectedBusId: null,
  trip: null,
  tripVehicles: null,
  focus: null,
  layersOpen: false,
  showBuses: true,
  showFerry: defaultMapAgencyToggles().showFerry,
  showNycFerry: defaultMapAgencyToggles().showNycFerry,
  selectedFerryVehicleId: null,
  showAllRouteColors: false,
  showFavoritesOnly: false,
  travelDirectionFilter: "all",
  locationDirection: null,
  pageDirection: null,
  lineFilter: [],
  networkRoutes: [],
  activeRoutes: null,
  scheduledRoutes: null,
  networkVehicles: null,
  networkVehiclesFetchedAt: null,
  networkVehiclesFeedFailed: false,
  liveBoardPolling: false,
  embedShowcase: false,
  userLocation: null,
  userLocationIsCustom: false,
  userLocationAtHub: false,
  gpsOutsideServiceArea: false,
  locateCustomPickerOpen: false,
  locateMenuOpenRequest: false,
  locationPick: null,
  deviceGps: null,
  gpsState: "live",
  arrivalsNearMiles: null,
};

function embedShowcaseInitialScene(): SceneState {
  const { lat, lon } = DOWNTOWN_HUB;
  return {
    ...EMPTY_SCENE,
    embedShowcase: true,
    userLocation: { lat, lon },
    userLocationIsCustom: true,
    userLocationAtHub: true,
    travelDirectionFilter: "all",
    lineFilter: [],
    showAllRouteColors: true,
    showFavoritesOnly: false,
    showFerry: false,
    showNycFerry: false,
    arrivalsNearMiles: ARRIVALS_NEAR_MILES,
  };
}

/** Line filters stay session-only. Ferry map toggles restore from the last visit. */
function initialScene(): SceneState {
  if (typeof window !== "undefined" && isEmbedSearch(window.location.search)) {
    return embedShowcaseInitialScene();
  }
  const stored = readUserLocation();
  const userLocation =
    stored && isInSimServiceArea(stored.lat, stored.lon)
      ? { lat: stored.lat, lon: stored.lon }
      : null;
  const ferryToggles =
    typeof window !== "undefined" ? readStoredMapAgencyToggles() : defaultMapAgencyToggles();
  return {
    ...EMPTY_SCENE,
    ...followLocation(EMPTY_SCENE, userLocation),
    ...ferryToggles,
    userLocation,
    gpsState: userLocation ? "checking" : "live",
    userLocationIsCustom: stored ? isCustomUserLocation(stored) : false,
    userLocationAtHub: stored ? isHubUserLocation(stored) : false,
    gpsOutsideServiceArea: stored ? storedOutsideServiceArea(stored) : false,
  };
}

type Action = { type: "patch"; patch: Partial<SceneState> };

function reducer(state: SceneState, action: Action): SceneState {
  const next = { ...state, ...action.patch };
  // The showcase map always draws both directions.
  if (action.patch.userLocation && !next.embedShowcase) {
    const { travelDirectionFilter, locationDirection } = followLocation(next, next.userLocation);
    Object.assign(next, { travelDirectionFilter, locationDirection });
  }
  for (const key of Object.keys(action.patch) as (keyof SceneState)[]) {
    if (next[key] !== state[key]) return next;
  }
  return state;
}

export type SceneApi = SceneState & {
  /** Merge several fields in one update. */
  setScene: (patch: Partial<SceneState>) => void;
  setSelectedRoute: (route: string | null) => void;
  setSelectedStopKey: (key: string | null) => void;
  setSelectedBusId: (id: string | null) => void;
  setTrip: (trip: SceneTrip | null) => void;
  setFocus: (focus: SceneFocus | null) => void;
  setLayersOpen: (open: boolean) => void;
  setShowBuses: (show: boolean) => void;
  setTravelDirectionFilter: (filter: TravelDirectionFilter) => void;
  setUserLocation: (loc: LatLon | null) => void;
};

const SceneContext = createContext<SceneApi | null>(null);

export function SceneProvider({ children }: { children: ComponentChildren }) {
  const [state, dispatch] = useReducer(reducer, undefined, initialScene);
  const setScene = useCallback(
    (patch: Partial<SceneState>) => {
      if (typeof patch.showFerry === "boolean") {
        persistMapAgencyToggle("showFerry", patch.showFerry);
      }
      if (typeof patch.showNycFerry === "boolean") {
        persistMapAgencyToggle("showNycFerry", patch.showNycFerry);
      }
      dispatch({ type: "patch", patch });
    },
    [],
  );
  const api = useMemo<SceneApi>(
    () => ({
      ...state,
      setScene,
      setSelectedRoute: (selectedRoute) => setScene({ selectedRoute }),
      setSelectedStopKey: (selectedStopKey) => setScene({ selectedStopKey }),
      setSelectedBusId: (selectedBusId) => setScene({ selectedBusId }),
      setTrip: (trip) => setScene({ trip }),
      setFocus: (focus) => setScene({ focus }),
      setLayersOpen: (layersOpen) => setScene({ layersOpen }),
      setShowBuses: (showBuses) => setScene({ showBuses }),
      setTravelDirectionFilter: (travelDirectionFilter) =>
        setScene({ travelDirectionFilter }),
      setUserLocation: (userLocation) => setScene({ userLocation }),
    }),
    [state, setScene],
  );
  return <SceneContext.Provider value={api}>{children}</SceneContext.Provider>;
}

export function useScene(): SceneApi {
  const ctx = useContext(SceneContext);
  if (!ctx) throw new Error("useScene must be used inside <SceneProvider>");
  return ctx;
}

function focusKey(focus: SceneFocus | null | undefined): string {
  return focus ? `${focus.lat},${focus.lon},${focus.zoom ?? ""}` : "";
}

/**
 * For views: set scene fields while mounted, reset exactly those fields to their
 * empty value on unmount. Re-applies when a value changes (focus compares by
 * lat/lon/zoom, other fields by identity). Pass a stable set of keys per call site.
 *
 *   useSceneFields({ selectedRoute: routeId, selectedBusId: bus ?? null });
 */
export function useSceneFields(fields: Partial<SceneState>): void {
  const { setScene } = useScene();
  const keys = Object.keys(fields) as (keyof SceneState)[];
  const keysRef = useRef(keys);
  keysRef.current = keys;
  const fieldsRef = useRef(fields);
  fieldsRef.current = fields;

  const deps = keys.map((k) =>
    k === "focus" ? focusKey(fields.focus) : fields[k],
  );

  useEffect(() => {
    setScene(fieldsRef.current);
  }, deps);

  useEffect(
    () => () => {
      const reset: Partial<SceneState> = {};
      for (const k of keysRef.current) {
        (reset as Record<string, unknown>)[k] = EMPTY_SCENE[k];
      }
      setScene(reset);
    },
    [setScene],
  );
}

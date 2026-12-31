export type TrackingState =
  | "live"
  | "scheduled"
  | "stale"
  | "not_monitored"
  | "cancelled"
  | "no_scheduled_service";

export type SchedulePunctuality = "early" | "on_time" | "late" | null;

export type ArrivalSources = {
  schedule?: {
    tripId: string;
    headsign: string;
    aimedArrivalTime: string;
  };
  live?: {
    tripId: string | null;
    vehicleRef: string | null;
    destinationName: string;
    expectedArrivalTime: string | null;
    aimedArrivalTime: string | null;
  };
};

export interface StopArrival {
  lineRef: string;
  routeShortName: string;
  directionId?: 0 | 1 | null;
  destinationName: string;
  expectedArrivalTime: string | null;
  aimedArrivalTime: string | null;
  minutesAway: number | null;
  distanceFromStopMeters: number | null;
  numberOfStopsAway: number | null;
  proximityText: string | null;
  occupancy: {
    summary?: string;
    passengerCount?: number;
    capacity?: number;
    loadFactor?: string;
  } | null;
  trackingState: TrackingState;
  vehicleRecordedAtTime: string | null;
  vehicleRef: string | null;
  tripId?: string | null;
  sources?: ArrivalSources;
  schedulePunctuality: SchedulePunctuality;
  scheduleDeltaMinutes: number | null;
  observationAgeSeconds: number | null;
}

export interface ServiceAlert {
  situationId: string;
  summary: string;
  description: string;
  affectedLineRefs: string[];
  agencyId?: string;
}

export interface StopMonitoringPayload {
  stopCode: string;
  responseTimestamp: string;
  fetchedAt: string;
  arrivals: StopArrival[];
  alerts: ServiceAlert[];
  canceledTripIds?: string[];
  /** Set when live MTA times failed and these rows are schedule-only. */
  live?: "unavailable";
}

export interface StopInfoPayload {
  id: string;
  code: string;
  name: string;
  lat: number;
  lon: number;
  direction: string | null;
  routes: Array<{
    id: string;
    shortName: string;
    longName: string;
    color: string | null;
    textColor: string | null;
  }>;
  fetchedAt?: string;
}

export interface VehiclePosition {
  vehicleRef: string | null;
  tripId?: string | null;
  lineRef?: string;
  routeShortName: string;
  directionId?: 0 | 1 | null;
  destinationName: string;
  lat?: number | null;
  lon?: number | null;
  bearing?: number | null;
  currentStopName: string | null;
  numberOfStopsAway: number | null;
  distanceFromStopMeters: number | null;
  proximityText: string | null;
  /** Stop the bus is next approaching (matches the stop ids in the route layout). */
  nextStopId?: string | null;
  /** Whole minutes until it gets there, when the feed has an expected time. */
  minutesAway?: number | null;
  occupancy: StopArrival["occupancy"];
  trackingState: TrackingState;
  observationAgeSeconds: number | null;
}

export interface VehicleMonitoringPayload {
  lineRef: string;
  responseTimestamp: string;
  fetchedAt: string;
  vehicles: VehiclePosition[];
  alerts: ServiceAlert[];
  /** Set when the live MTA vehicle call failed. */
  feedStatus?: "operator_failed";
}

export type RouteStatusItem = {
  shortName: string;
  running: boolean;
  firstBusLabel: string | null;
  todayFirstMinutes: number | null;
  todayLastMinutes: number | null;
};

export type RoutesStatusPayload = {
  timezone: string;
  asOf: string;
  scheduleBuiltAt: string;
  /** When false, route running windows are omitted (stale static feed). */
  scheduleReliable?: boolean;
  direction?: string;
  routes: RouteStatusItem[];
};

export type NearbyStopResult = {
  routeShortName: string;
  stopId: string;
  stopName: string;
  distanceMeters: number;
  walkMinutes: number;
  distanceLabel?: string;
};

export type NearbySimStop = {
  stopId: string;
  name: string;
  lat: number;
  lon: number;
  walkMinutes: number;
  distanceMeters: number;
  directionLabel: string;
};

export type StopsNearbyPayload = {
  asOf: string;
  commute: import("@config/favorites").CommuteDirection;
  stops: NearbySimStop[];
  /** True when nothing is within 0.5 mi and `stops` are the nearest few at any distance. */
  beyondRange?: boolean;
};

export type NearbyDirectionHint = {
  kind: "switch_direction";
  message: string;
  suggestedDirection: "to_city" | "from_city";
};

export type NearbyRoutesPayload = {
  direction: string;
  asOf: string;
  results: NearbyStopResult[];
  hint?: NearbyDirectionHint;
  userOnStatenIsland?: boolean;
  placeLabel?: string;
};

export type BusAlertsPayload = {
  fetchedAt: string | null;
  alerts: ServiceAlert[];
  /** Agency ids whose alert feed failed on this response. */
  failed?: string[];
};

export type GtfsGeoBundle = {
  stops: Record<string, { name: string; lat: number; lon: number }>;
  routeDirectionStops: Record<string, Record<string, string[]>>;
  routeDirectionBoardStops?: Record<string, Record<string, string[]>>;
  routeDirectionAlightStops?: Record<string, Record<string, string[]>>;
  routeDirectionPatterns?: Record<
    string,
    Record<string, Array<{ patternId: string; stopIds: string[] }>>
  >;
  agencies?: Record<
    string,
    {
      agencyId: string;
      stops: Record<
        string,
        { name: string; lat: number; lon: number; routeIds?: string[] }
      >;
      lines: Record<string, Array<[number, number]>>;
    }
  >;
};

export type GeocodeResult = {
  label: string;
  lat: number;
  lon: number;
  layer?: string;
  /** Street address of a named place, shown under its name. */
  address?: string;
  source?: "geosearch" | "places";
};

export type StopSuggestion = {
  stopId: string;
  name: string;
  lat: number;
  lon: number;
  routes?: string[];
};

export type NearestScopedStop = {
  stopId: string;
  stopName: string;
  lat: number;
  lon: number;
  distanceMeters: number;
  walkMinutes: number;
  routes: string[];
};

export type TripPlanOption = {
  routeShortName: string;
  directionId: 0 | 1;
  patternId: string;
  boardStopId: string;
  boardStopName: string;
  alightStopId: string;
  alightStopName: string;
  stopCount?: number;
  walkToMinutes: number;
  walkFromMinutes: number;
  walkToMeters: number;
  walkFromMeters: number;
  rideMinutesEstimate: number;
  waitMinutes: number | null;
  waitSource: "live" | "scheduled";
  totalMinutesEstimate: number | null;
  /** Next timetable departures (ISO) when there is no live wait; never implies a wait. */
  scheduledDepartures?: string[];
  nextArrivals: StopArrival[];
  boardLat: number;
  boardLon: number;
  alightLat: number;
  alightLon: number;
  pathCoords: Array<{ lat: number; lon: number; name: string }>;
  pathStopIds: string[];
  patternStopIds?: string[];
};

export type NetworkMapDirection = {
  directionId: number;
  shapeRef: string | null;
  stopIds: string[];
};

export type NetworkMapStopEntry =
  | [string, number, number]
  | [string, number, number, number];

export type RouteLayoutStop = {
  stopId: string;
  name: string;
  lat: number;
  lon: number;
  dropOffOnly: boolean;
};

export type RouteLayoutDirection = {
  directionId: number;
  directionLabel: string;
  stops: RouteLayoutStop[];
};

export type RouteOperatingHoursSegment = {
  dayLabel: string;
  timesLabel: string;
};

export type RouteLayoutPayload = {
  route: string;
  directions: RouteLayoutDirection[];
  /** GTFS schedule summary, e.g. "Weekdays · 5:15–9:52 AM & 3:50–8:22 PM". */
  operatingHoursCaption?: string | null;
  operatingHoursSegments?: RouteOperatingHoursSegment[] | null;
};

export type NetworkMapData = {
  builtAt: string;
  routeCount?: number;
  stops: Record<string, NetworkMapStopEntry>;
  routes: Record<
    string,
    {
      directions: NetworkMapDirection[];
    }
  >;
  linesEtag?: string;
  /** Present in committed GTFS fixture files / server bundle only. */
  shapes?: Record<string, [number, number][]>;
  shapeGaps?: Record<string, number[]>;
};

export type NetworkMapLinesPayload = {
  builtAt?: string;
  etag?: string;
  geometrySource?: string;
  lines: GeoJSON.FeatureCollection;
  /** Route sets that `lines` features' `ov` ranges point into (shared streets). */
  overlapSets?: string[];
  stops: GeoJSON.FeatureCollection;
  /** Derived client-side from `lines` (route + dir per feature). */
  directionShapes?: import("./bus-route-bearing").RouteDirectionShapes;
};

export type CompactNetworkVehicle = {
  route: string;
  lineRef: string;
  directionId: 0 | 1 | null;
  direction: string | null;
  lat: number;
  lon: number;
  bearing: number | null;
  occupancy: string | null;
  id: string | null;
  tripId?: string | null;
  nextStopId: string | null;
};

export type NetworkVehiclesPayload = {
  asOf: string;
  fetchedAt: string;
  source: string;
  feedStatus?: string;
  error?: string;
  routes: string[];
  vehicles: CompactNetworkVehicle[];
  upstreamCalls?: number;
  fetchMode?: "operator" | "batched-lines";
  partialErrors?: string[];
};

export type TripPlanPayload = {
  asOf: string;
  scheduleBuiltAt?: string;
  scheduleReliable?: boolean;
  options: TripPlanOption[];
  noGoodRoute?: boolean;
  reason?: "not_running" | "no_stops_nearby" | "schedule_unavailable";
  nextServiceAt?: string | null;
  message?: string;
  noStopsNearbyEnd?: "start" | "destination" | "both";
  nearestOriginStop?: NearestScopedStop | null;
  nearestDestinationStop?: NearestScopedStop | null;
  limits: {
    walkRadiusMiles?: number;
    originWalkMaxMiles?: number;
    destWalkMaxMiles?: number;
    monitoredBoardStops: number;
    waitSource?: string;
    rideTimeEstimate?: string;
    note?: string;
  };
};
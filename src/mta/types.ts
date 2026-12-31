export type TrackingState =
  | "live"
  | "scheduled"
  | "stale"
  | "not_monitored"
  | "cancelled"
  | "no_scheduled_service";

export type SchedulePunctuality = "early" | "on_time" | "late" | null;

export interface NormalizedOccupancy {
  summary?: string;
  passengerCount?: number;
  capacity?: number;
  loadFactor?: string;
}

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
  occupancy: NormalizedOccupancy | null;
  trackingState: TrackingState;
  vehicleRecordedAtTime: string | null;
  vehicleRef: string | null;
  tripId?: string | null;
  sources?: ArrivalSources;
  monitored: boolean;
  progressStatus: string[];
  schedulePunctuality: SchedulePunctuality;
  scheduleDeltaMinutes: number | null;
  observationAgeSeconds: number | null;
}

export interface ServiceAlert {
  situationId: string;
  summary: string;
  description: string;
  creationTime: string | null;
  publicationStart: string | null;
  publicationEnd: string | null;
  affectedLineRefs: string[];
  /** Present on multi-agency alert unions; omitted on legacy bus payloads. */
  agencyId?: string;
}

export interface StopMonitoringPayload {
  stopCode: string;
  responseTimestamp: string;
  fetchedAt: string;
  cacheAgeSeconds: number | null;
  arrivals: StopArrival[];
  alerts: ServiceAlert[];
  /** Normalized trip ids the live feed marked canceled. Omitted on older cached payloads. */
  canceledTripIds?: string[];
  /** Set when live MTA times failed and these rows are schedule-only. */
  live?: "unavailable";
}

export interface VehiclePosition {
  vehicleRef: string | null;
  tripId?: string | null;
  lineRef: string;
  routeShortName: string;
  /** GTFS direction_id from SIRI DirectionRef (0 | 1), when present. */
  directionId: 0 | 1 | null;
  destinationName: string;
  lat: number;
  lon: number;
  bearing: number | null;
  recordedAtTime: string | null;
  trackingState: TrackingState;
  occupancy: NormalizedOccupancy | null;
  currentStopName: string | null;
  numberOfStopsAway: number | null;
  distanceFromStopMeters: number | null;
  proximityText: string | null;
  /** GTFS stop id of the stop the bus is next approaching (MonitoredCall.StopPointRef, agency prefix removed). */
  nextStopId: string | null;
  /** Whole minutes until the bus reaches that stop, from ExpectedArrivalTime vs. the response timestamp. */
  minutesAway: number | null;
  observationAgeSeconds: number | null;
}

export interface VehicleMonitoringPayload {
  lineRef: string;
  responseTimestamp: string;
  fetchedAt: string;
  cacheAgeSeconds: number | null;
  vehicles: VehiclePosition[];
  alerts: ServiceAlert[];
  /** Set when the live MTA vehicle call failed. Not cached as a good answer. */
  feedStatus?: "operator_failed";
}

export interface RouteShapePoint {
  lat: number;
  lon: number;
}

export interface RouteDirectionShape {
  id: string;
  name: string;
  polylines: RouteShapePoint[][];
  stopIds: string[];
}

export interface RouteMapPayload {
  lineRef: string;
  routeShortName: string;
  responseTimestamp: string;
  fetchedAt: string;
  directions: RouteDirectionShape[];
  stops: Array<{
    id: string;
    code: string;
    name: string;
    lat: number;
    lon: number;
  }>;
  vehicles: VehiclePosition[];
  alerts: ServiceAlert[];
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
}

export interface AgencyRoute {
  id: string;
  shortName: string;
  longName: string;
  color: string | null;
  textColor: string | null;
  agencyId: string;
}
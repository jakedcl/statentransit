import { shortRouteName } from "../../config/route-identity";
import type {
  NormalizedOccupancy,
  SchedulePunctuality,
  ServiceAlert,
  StopArrival,
  TrackingState,
  VehiclePosition,
} from "./types";
import {
  minutesBetween,
  parseMtaDateTime,
  secondsBetween,
  vehicleObservationAgeSeconds,
} from "./time";

type JsonValue = string | number | boolean | null | JsonObject | JsonValue[];
interface JsonObject {
  [key: string]: JsonValue;
}

function asObject(value: JsonValue | undefined): JsonObject | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value;
}

function asArray<T = JsonObject>(value: JsonValue | undefined): T[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => item && typeof item === "object") as T[];
}

/** SIRI ProgressStatus is a string or a list of strings. */
function stringList(value: JsonValue | undefined): string[] {
  if (typeof value === "string") return [value];
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function firstString(value: JsonValue | undefined): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    const first = value.find((v) => typeof v === "string");
    return typeof first === "string" ? first : null;
  }
  return null;
}

function parseDirectionRef(journey: JsonObject): 0 | 1 | null {
  const raw = journey.DirectionRef;
  if (raw === 0 || raw === "0") return 0;
  if (raw === 1 || raw === "1") return 1;
  if (typeof raw === "string") {
    const n = Number(raw.trim());
    if (n === 0) return 0;
    if (n === 1) return 1;
  }
  if (typeof raw === "number" && (raw === 0 || raw === 1)) {
    return raw;
  }
  return null;
}

function parseOccupancy(journey: JsonObject): NormalizedOccupancy | null {
  const occupancy: NormalizedOccupancy = {};
  const summary = firstString(journey.Occupancy);
  if (summary) occupancy.summary = summary;

  const call = asObject(journey.MonitoredCall);
  const extensions = call ? asObject(call.Extensions) : null;
  const capacities = extensions ? asObject(extensions.Capacities) : null;
  if (capacities) {
    if (typeof capacities.EstimatedPassengerCount === "number") {
      occupancy.passengerCount = capacities.EstimatedPassengerCount;
    }
    if (typeof capacities.EstimatedPassengerCapacity === "number") {
      occupancy.capacity = capacities.EstimatedPassengerCapacity;
    }
    const load = firstString(capacities.EstimatedPassengerLoadFactor);
    if (load) occupancy.loadFactor = load;
  }

  return Object.keys(occupancy).length > 0 ? occupancy : null;
}

export function isJourneyCancelled(journey: JsonObject): boolean {
  const situationRef = asArray(journey.SituationRef);
  if (
    situationRef.some((ref) =>
      firstString(ref.SituationSimpleRef)?.includes("cancel"),
    )
  ) {
    return true;
  }

  const progress = stringList(journey.ProgressStatus).map((p) => p.toLowerCase());
  if (progress.some((p) => p.includes("cancel"))) return true;

  const call = asObject(journey.MonitoredCall);
  const cancellation = call ? asObject(call.Cancellation) : null;
  if (cancellation) return true;

  const journeyRef = asObject(journey.FramedVehicleJourneyRef);
  if (journeyRef && journeyRef.DatedVehicleJourneyRef === "null") return true;

  return false;
}

export function resolveTrackingState(params: {
  journey: JsonObject;
  responseTimestamp: string;
  recordedAtTime: string | null;
}): TrackingState {
  if (isJourneyCancelled(params.journey)) return "cancelled";

  const monitored = journeyMonitored(params.journey);
  const hasVehicle = Boolean(firstString(params.journey.VehicleRef));

  if (!hasVehicle && !monitored) return "no_scheduled_service";
  if (!monitored) return "not_monitored";

  if (params.recordedAtTime) {
    const age = secondsBetween(params.recordedAtTime, params.responseTimestamp);
    if (age !== null && age > 90) return "stale";
  }

  return "live";
}

function journeyMonitored(journey: JsonObject): boolean {
  return journey.Monitored === true;
}

const PUNCTUALITY_THRESHOLD_MIN = 2;

function schedulePunctuality(
  aimed: string | null,
  expected: string | null,
): { schedulePunctuality: SchedulePunctuality; scheduleDeltaMinutes: number | null } {
  if (!aimed || !expected) {
    return { schedulePunctuality: null, scheduleDeltaMinutes: null };
  }
  const aimedDate = parseMtaDateTime(aimed);
  const expectedDate = parseMtaDateTime(expected);
  if (!aimedDate || !expectedDate) {
    return { schedulePunctuality: null, scheduleDeltaMinutes: null };
  }
  const deltaMin = Math.round(
    (expectedDate.getTime() - aimedDate.getTime()) / 60_000,
  );
  if (Math.abs(deltaMin) < PUNCTUALITY_THRESHOLD_MIN) {
    return { schedulePunctuality: "on_time", scheduleDeltaMinutes: 0 };
  }
  if (deltaMin > 0) {
    return { schedulePunctuality: "late", scheduleDeltaMinutes: deltaMin };
  }
  return {
    schedulePunctuality: "early",
    scheduleDeltaMinutes: Math.abs(deltaMin),
  };
}

function parseVisit(
  visit: JsonObject,
  responseTimestamp: string,
): StopArrival | null {
  const journey = asObject(visit.MonitoredVehicleJourney);
  if (!journey) return null;

  const lineRef = firstString(journey.LineRef);
  if (!lineRef) return null;

  const call = asObject(journey.MonitoredCall);
  const expectedArrival =
    firstString(call?.ExpectedArrivalTime) ??
    firstString(call?.ExpectedDepartureTime);
  const aimedArrival = firstString(call?.AimedArrivalTime);
  const recordedAt = firstString(visit.RecordedAtTime);

  const minutesAway =
    expectedArrival != null
      ? minutesBetween(responseTimestamp, expectedArrival)
      : null;

  const punctuality = schedulePunctuality(aimedArrival, expectedArrival);

  return {
    lineRef,
    routeShortName: firstString(journey.PublishedLineName) ?? shortRouteName(lineRef),
    directionId: parseDirectionRef(journey),
    destinationName: firstString(journey.DestinationName) ?? "Unknown",
    expectedArrivalTime: expectedArrival,
    aimedArrivalTime: aimedArrival,
    minutesAway,
    distanceFromStopMeters:
      typeof call?.DistanceFromStop === "number" ? call.DistanceFromStop : null,
    numberOfStopsAway:
      typeof call?.NumberOfStopsAway === "number"
        ? call.NumberOfStopsAway
        : null,
    proximityText: firstString(call?.ArrivalProximityText),
    occupancy: parseOccupancy(journey),
    trackingState: resolveTrackingState({
      journey,
      responseTimestamp,
      recordedAtTime: recordedAt,
    }),
    vehicleRecordedAtTime: recordedAt,
    vehicleRef: firstString(journey.VehicleRef),
    tripId: firstString(asObject(journey.FramedVehicleJourneyRef)?.DatedVehicleJourneyRef),
    monitored: journeyMonitored(journey),
    progressStatus: stringList(journey.ProgressStatus),
    ...punctuality,
    observationAgeSeconds: vehicleObservationAgeSeconds(
      recordedAt,
      responseTimestamp,
    ),
  };
}

export function parseSituationExchange(
  delivery: JsonValue | undefined,
): ServiceAlert[] {
  const deliveries = Array.isArray(delivery) ? delivery : delivery ? [delivery] : [];
  const byId = new Map<string, ServiceAlert>();

  for (const item of deliveries) {
    const d = asObject(item as JsonValue);
    const situations = asObject(d?.Situations);
    const elements = asArray(situations?.PtSituationElement);
    for (const el of elements) {
      const situationId =
        firstString(el.SituationNumber) ?? firstString(el.SituationSimpleRef);
      if (!situationId) continue;
      if (byId.has(situationId)) continue;

      const affects = asObject(el.Affects);
      const journeys = asObject(affects?.VehicleJourneys);
      const affected = asArray(journeys?.AffectedVehicleJourney)
        .map((j) => firstString(j.LineRef))
        .filter((v): v is string => Boolean(v));

      const pub = asObject(el.PublicationWindow);

      byId.set(situationId, {
        situationId,
        summary: firstString(el.Summary) ?? "",
        description: firstString(el.Description) ?? "",
        creationTime: firstString(el.CreationTime),
        publicationStart: firstString(pub?.StartTime),
        publicationEnd: firstString(pub?.EndTime),
        affectedLineRefs: affected,
      });
    }
  }

  return [...byId.values()];
}

export function parseStopMonitoringResponse(
  body: unknown,
  _stopCode: string,
): { responseTimestamp: string; arrivals: StopArrival[]; alerts: ServiceAlert[] } {
  const root = asObject(body as JsonValue);
  const siri = asObject(root?.Siri);
  const delivery = asObject(siri?.ServiceDelivery);
  const responseTimestamp =
    firstString(delivery?.ResponseTimestamp) ?? new Date().toISOString();

  const stopDelivery = asArray(
    delivery?.StopMonitoringDelivery as JsonValue,
  )[0];
  const visits = asArray(stopDelivery?.MonitoredStopVisit);
  const arrivals = visits
    .map((v) => parseVisit(v, responseTimestamp))
    .filter((v): v is StopArrival => v !== null)
    .sort((a, b) => {
      const am = a.minutesAway ?? Number.MAX_SAFE_INTEGER;
      const bm = b.minutesAway ?? Number.MAX_SAFE_INTEGER;
      return am - bm;
    });

  const alerts = parseSituationExchange(delivery?.SituationExchangeDelivery);

  return { responseTimestamp, arrivals, alerts };
}

/** "MTA_404206" -> "404206" (the id the layout and stop pages use). */
function gtfsStopId(ref: string | null): string | null {
  if (!ref) return null;
  const id = ref.includes("_") ? ref.slice(ref.lastIndexOf("_") + 1) : ref;
  return id.trim() || null;
}

function expectedMinutes(expected: string | null, asOf: string): number | null {
  if (!expected) return null;
  return minutesBetween(asOf, expected);
}

export function parseVehicleMonitoringResponse(body: unknown): {
  lineRef: string;
  responseTimestamp: string;
  vehicles: VehiclePosition[];
  alerts: ServiceAlert[];
} {
  const root = asObject(body as JsonValue);
  const siri = asObject(root?.Siri);
  const delivery = asObject(siri?.ServiceDelivery);
  const responseTimestamp =
    firstString(delivery?.ResponseTimestamp) ?? new Date().toISOString();

  const vehicleDeliveries = asArray(
    delivery?.VehicleMonitoringDelivery as JsonValue,
  );

  let lineRef = "";
  const vehicles: VehiclePosition[] = [];

  for (const vehicleDelivery of vehicleDeliveries) {
    const activities = asArray(vehicleDelivery?.VehicleActivity);
    for (const activity of activities) {
    const journey = asObject(activity.MonitoredVehicleJourney);
    if (!journey) continue;
    const thisLine = firstString(journey.LineRef);
    if (thisLine && !lineRef) lineRef = thisLine;

    const loc = asObject(journey.VehicleLocation);
    const lat = typeof loc?.Latitude === "number" ? loc.Latitude : null;
    const lon = typeof loc?.Longitude === "number" ? loc.Longitude : null;
    if (lat === null || lon === null) continue;

    const recordedAt = firstString(activity.RecordedAtTime);
    const call = asObject(journey.MonitoredCall);

    vehicles.push({
      vehicleRef: firstString(journey.VehicleRef),
      tripId: firstString(asObject(journey.FramedVehicleJourneyRef)?.DatedVehicleJourneyRef),
      lineRef: thisLine ?? "",
      routeShortName:
        firstString(journey.PublishedLineName) ?? shortRouteName(thisLine ?? ""),
      directionId: parseDirectionRef(journey),
      destinationName: firstString(journey.DestinationName) ?? "Unknown",
      lat,
      lon,
      bearing: typeof journey.Bearing === "number" ? journey.Bearing : null,
      recordedAtTime: recordedAt,
      trackingState: resolveTrackingState({
        journey,
        responseTimestamp,
        recordedAtTime: recordedAt,
      }),
      occupancy: parseOccupancy(journey),
      currentStopName: firstString(call?.StopPointName),
      numberOfStopsAway:
        typeof call?.NumberOfStopsAway === "number" ? call.NumberOfStopsAway : null,
      distanceFromStopMeters:
        typeof call?.DistanceFromStop === "number" ? call.DistanceFromStop : null,
      proximityText: firstString(call?.ArrivalProximityText),
      nextStopId: gtfsStopId(firstString(call?.StopPointRef)),
      minutesAway: expectedMinutes(
        firstString(call?.ExpectedArrivalTime),
        responseTimestamp,
      ),
      observationAgeSeconds: vehicleObservationAgeSeconds(
        recordedAt,
        responseTimestamp,
      ),
    });
    }
  }

  const alerts = parseSituationExchange(delivery?.SituationExchangeDelivery);

  return { lineRef, responseTimestamp, vehicles, alerts };
}

/** Decode Google-encoded polyline to lat/lon points */
export function decodePolyline(encoded: string): Array<{ lat: number; lon: number }> {
  let index = 0;
  let lat = 0;
  let lon = 0;
  const coordinates: Array<{ lat: number; lon: number }> = [];

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    const deltaLat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += deltaLat;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    const deltaLon = result & 1 ? ~(result >> 1) : result >> 1;
    lon += deltaLon;

    coordinates.push({ lat: lat / 1e5, lon: lon / 1e5 });
  }

  return coordinates;
}

export function parseOneBusAwayStop(body: unknown): {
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
} | null {
  const root = asObject(body as JsonValue);
  const data = asObject(root?.data);
  const stop = asObject(data);
  if (!stop) return null;

  const routes = asArray(stop.routes).map((r) => ({
    id: firstString(r.id) ?? "",
    shortName: firstString(r.shortName) ?? "",
    longName: firstString(r.longName) ?? "",
    color: firstString(r.color),
    textColor: firstString(r.textColor),
  }));

  return {
    id: firstString(stop.id) ?? "",
    code: firstString(stop.code) ?? "",
    name: firstString(stop.name) ?? "",
    lat: typeof stop.lat === "number" ? stop.lat : 0,
    lon: typeof stop.lon === "number" ? stop.lon : 0,
    direction: firstString(stop.direction),
    routes,
  };
}

export function parseAgencyRoutes(body: unknown): Array<{
  id: string;
  shortName: string;
  longName: string;
  color: string | null;
  textColor: string | null;
  agencyId: string;
}> {
  const root = asObject(body as JsonValue);
  const data = asObject(root?.data);
  const list = asArray(data?.list);
  return list
    .map((r) => ({
      id: firstString(r.id) ?? "",
      shortName: firstString(r.shortName) ?? "",
      longName: firstString(r.longName) ?? "",
      color: firstString(r.color),
      textColor: firstString(r.textColor),
      agencyId: firstString(r.agencyId) ?? firstString(asObject(r.agency)?.id) ?? "",
    }))
    .filter((r) => r.id);
}

export function isParseableTimestamp(value: string): boolean {
  return parseMtaDateTime(value) !== null;
}
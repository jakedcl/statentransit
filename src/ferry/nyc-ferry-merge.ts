import { formatNamespacedStopId } from "../gtfs/agency-types";
import type { NycFerryDeparture } from "./nyc-ferry-schedule";
import { NYCFERRY_AGENCY_ID } from "./nyc-ferry-schedule";
import type { NycFerryRtSnapshot } from "./nyc-ferry-rt";

export type NycFerryLiveDeparture = NycFerryDeparture & {
  status: "live" | "scheduled";
  scheduledDepartureTime: string;
  vehicleId: string | null;
  vehicleLat: number | null;
  vehicleLon: number | null;
};

const CANCELED_TRIP = 3;
const SKIPPED_STOP = 1;

function unixToIso(seconds: number): string {
  return new Date(seconds * 1000).toISOString();
}

/**
 * Overlay GTFS-RT trip updates onto scheduled departures.
 * A matching trip+stop update becomes `live`; otherwise the row stays `scheduled`.
 */
export function mergeNycFerryDepartures(
  scheduled: NycFerryDeparture[],
  tripUpdates: NycFerryRtSnapshot | null,
  vehicles: NycFerryRtSnapshot | null,
  at: Date,
  limit: number,
): NycFerryLiveDeparture[] {
  const updatesByTrip = new Map(
    (tripUpdates?.tripUpdates ?? []).map((tu) => [tu.tripId, tu]),
  );
  const vehicleByTrip = new Map(
    (vehicles?.vehicles ?? [])
      .filter((v) => v.tripId)
      .map((v) => [v.tripId as string, v]),
  );
  const nowMs = at.getTime();
  const merged: NycFerryLiveDeparture[] = [];

  for (const row of scheduled) {
    const tu = updatesByTrip.get(row.tripId);
    if (tu?.scheduleRelationship === CANCELED_TRIP) continue;

    const localStopId = row.stopId.startsWith("nycf:")
      ? row.stopId.slice("nycf:".length)
      : row.stopId;
    const stopUpdate = tu?.stops.find((s) => s.stopId === localStopId);
    if (stopUpdate?.scheduleRelationship === SKIPPED_STOP) continue;

    let departureTime = row.departureTime;
    let status: "live" | "scheduled" = "scheduled";
    const liveUnix =
      stopUpdate?.departureTime ??
      stopUpdate?.arrivalTime ??
      null;
    if (liveUnix != null) {
      departureTime = unixToIso(liveUnix);
      status = "live";
    } else if (
      stopUpdate?.departureDelay != null ||
      stopUpdate?.arrivalDelay != null
    ) {
      const delay = stopUpdate.departureDelay ?? stopUpdate.arrivalDelay ?? 0;
      departureTime = new Date(Date.parse(row.departureTime) + delay * 1000).toISOString();
      status = "live";
    }

    if (Date.parse(departureTime) < nowMs) continue;

    const vehicle = vehicleByTrip.get(row.tripId);
    merged.push({
      ...row,
      departureTime,
      scheduledDepartureTime: row.departureTime,
      status,
      vehicleId: tu?.vehicleId ?? vehicle?.vehicleId ?? null,
      vehicleLat: vehicle?.lat ?? null,
      vehicleLon: vehicle?.lon ?? null,
      destinationStopId: row.destinationStopId.startsWith("nycf:")
        ? row.destinationStopId
        : formatNamespacedStopId(NYCFERRY_AGENCY_ID, row.destinationStopId),
    });
  }

  merged.sort(
    (a, b) =>
      a.departureTime.localeCompare(b.departureTime) ||
      a.tripId.localeCompare(b.tripId),
  );
  return merged.slice(0, limit);
}

import type { StopArrival } from "./types";

export type OccupancyLevel = "lots" | "some" | "packed" | "unknown";

/** Shown when the MTA feed omits occupancy for this bus or arrival. */
export const PASSENGER_INFO_UNAVAILABLE = "Passenger info unavailable";

export function hasOccupancyData(o: StopArrival["occupancy"] | undefined | null): boolean {
  if (!o) return false;
  if (o.summary || o.loadFactor) return true;
  if (
    typeof o.passengerCount === "number" &&
    typeof o.capacity === "number" &&
    o.capacity > 0
  ) {
    return true;
  }
  return false;
}

export function occupancyLevel(
  o: StopArrival["occupancy"],
): { level: OccupancyLevel; label: string } {
  if (!o || !hasOccupancyData(o)) {
    return { level: "unknown", label: PASSENGER_INFO_UNAVAILABLE };
  }

  const load = (o.loadFactor ?? o.summary ?? "").toLowerCase();
  if (load.includes("manyseats") || load.includes("many")) {
    return { level: "lots", label: "Lots of room" };
  }
  if (load.includes("few") || load === "seatsavailable") {
    return { level: "some", label: "Some seats" };
  }
  if (load.includes("standing") || load.includes("full")) {
    return { level: "packed", label: "Packed" };
  }

  if (
    typeof o.passengerCount === "number" &&
    typeof o.capacity === "number" &&
    o.capacity > 0
  ) {
    const ratio = o.passengerCount / o.capacity;
    if (ratio < 0.35) return { level: "lots", label: "Lots of room" };
    if (ratio < 0.7) return { level: "some", label: "Some seats" };
    return { level: "packed", label: "Packed" };
  }

  if (o.summary) {
    const s = o.summary.toLowerCase();
    if (s.includes("seats")) return { level: "some", label: "Seats available" };
  }

  return { level: "unknown", label: PASSENGER_INFO_UNAVAILABLE };
}
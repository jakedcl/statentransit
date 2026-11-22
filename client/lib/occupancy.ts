import type { StopArrival } from "./types";

export type OccupancyLevel = "lots" | "some" | "packed" | "unknown";

export function occupancyLevel(
  o: StopArrival["occupancy"],
): { level: OccupancyLevel; label: string } {
  if (!o) return { level: "unknown", label: "" };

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

  return { level: "unknown", label: "" };
}
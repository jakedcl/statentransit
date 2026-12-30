import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { decodeGtfsRt } from "../src/ferry/gtfs-rt-decode";
import { mergeNycFerryDepartures } from "../src/ferry/nyc-ferry-merge";
import type { NycFerryDeparture } from "../src/ferry/nyc-ferry-schedule";

const rtDir = join(import.meta.dirname, "fixtures/nycferry/rt");

function snapshot(name: "tripupdate" | "vehicleposition") {
  const feed = decodeGtfsRt(new Uint8Array(readFileSync(join(rtDir, `${name}.pb`))));
  return {
    fetchedAt: "2026-12-30T18:56:46.000Z",
    feedTimestamp: feed.timestamp,
    tripUpdates: feed.tripUpdates,
    vehicles: feed.vehicles,
    alerts: feed.alerts,
  };
}

function dep(partial: Partial<NycFerryDeparture> & Pick<NycFerryDeparture, "tripId">): NycFerryDeparture {
  return {
    tripId: partial.tripId,
    stopId: partial.stopId ?? "nycf:137",
    destinationStopId: partial.destinationStopId ?? "nycf:138",
    departureTime: partial.departureTime ?? "2026-12-30T19:01:00.000Z",
    arrivalTime: partial.arrivalTime ?? "2026-12-30T19:30:00.000Z",
    serviceId: partial.serviceId ?? "1",
    serviceDate: partial.serviceDate ?? "20261230",
    routeId: partial.routeId ?? "SG",
    headsign: partial.headsign ?? "Midtown West 39th St-Pier 79",
    directionId: partial.directionId ?? 1,
  };
}

describe("NYC Ferry live merge", () => {
  const at = new Date("2026-12-30T18:50:00.000Z");

  it("marks a departure live when a matching trip update has a time", () => {
    const tu = snapshot("tripupdate");
    const vp = snapshot("vehicleposition");
    const liveStop = tu.tripUpdates
      .flatMap((row) => row.stops.map((s) => ({ tripId: row.tripId, ...s })))
      .find((s) => s.stopId === "137" && (s.departureTime || s.arrivalTime));
    expect(liveStop).toBeTruthy();
    const scheduled = [
      dep({
        tripId: liveStop!.tripId,
        departureTime: "2026-12-30T19:01:00.000Z",
      }),
      dep({ tripId: "no-rt", departureTime: "2026-12-30T19:10:00.000Z" }),
    ];
    const merged = mergeNycFerryDepartures(scheduled, tu, vp, at, 6);
    const live = merged.find((row) => row.tripId === liveStop!.tripId);
    const fallback = merged.find((row) => row.tripId === "no-rt");
    expect(live?.status).toBe("live");
    expect(live?.departureTime).not.toBe(live?.scheduledDepartureTime);
    expect(fallback?.status).toBe("scheduled");
  });

  it("keeps scheduled times when realtime is missing", () => {
    const merged = mergeNycFerryDepartures(
      [dep({ tripId: "3223" })],
      null,
      null,
      at,
      6,
    );
    expect(merged).toHaveLength(1);
    expect(merged[0]?.status).toBe("scheduled");
    expect(merged[0]?.departureTime).toBe("2026-12-30T19:01:00.000Z");
  });
});

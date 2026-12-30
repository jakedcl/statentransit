import { describe, expect, it } from "vitest";
import {
  nearbySiferryTerminal,
  siferryPlannerHint,
  SIFERRY_NEAR_MILES,
} from "../config/multimodal-hubs";
import {
  siferryMinutesAway,
  upcomingSiferryDepartures,
  type SiferryDeparture,
} from "../client/lib/siferry";

const boats: SiferryDeparture[] = [
  {
    tripId: "a",
    stopId: "sif:stgeorge",
    destinationStopId: "sif:whitehall",
    departureTime: "2026-12-30T17:00:00.000Z",
    arrivalTime: "2026-12-30T17:25:00.000Z",
    serviceId: "weekday",
    serviceDate: "2026-12-30",
  },
  {
    tripId: "b",
    stopId: "sif:stgeorge",
    destinationStopId: "sif:whitehall",
    departureTime: "2026-12-30T17:30:00.000Z",
    arrivalTime: "2026-12-30T17:55:00.000Z",
    serviceId: "weekday",
    serviceDate: "2026-12-30",
  },
  {
    tripId: "c",
    stopId: "sif:stgeorge",
    destinationStopId: "sif:whitehall",
    departureTime: "2026-12-30T18:00:00.000Z",
    arrivalTime: "2026-12-30T18:25:00.000Z",
    serviceId: "weekday",
    serviceDate: "2026-12-30",
  },
];

describe("SI Ferry nearby geofence", () => {
  it("matches St. George within 0.4 mi and ignores a mid-island point", () => {
    expect(SIFERRY_NEAR_MILES).toBe(0.4);
    expect(nearbySiferryTerminal(40.644169, -74.072201)?.stopId).toBe("sif:stgeorge");
    expect(nearbySiferryTerminal(40.70136, -74.012666)?.stopId).toBe("sif:whitehall");
    expect(nearbySiferryTerminal(40.6149, -74.1345)).toBeNull();
  });
});

describe("SI Ferry upcoming boats", () => {
  it("drops boats that already left and keeps the next few", () => {
    const now = new Date("2026-12-30T17:10:00.000Z");
    expect(upcomingSiferryDepartures(boats, now, 2).map((row) => row.tripId)).toEqual([
      "b",
      "c",
    ]);
    expect(siferryMinutesAway("2026-12-30T17:30:00.000Z", now)).toBe(20);
  });
});

describe("SI Ferry planner hint", () => {
  it("mentions the free ferry between St. George and Lower Manhattan", () => {
    const hint = siferryPlannerHint(
      { lat: 40.644169, lon: -74.072201 },
      { lat: 40.7075, lon: -74.011 },
    );
    expect(hint).toMatch(/free Staten Island Ferry/i);
    expect(
      siferryPlannerHint(
        { lat: 40.6149, lon: -74.1345 },
        { lat: 40.7075, lon: -74.011 },
      ),
    ).toBeNull();
  });
});

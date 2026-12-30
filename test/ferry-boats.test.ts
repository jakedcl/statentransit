import { describe, expect, it } from "vitest";
import { ferryBoatsAt, ferryProgress, type LonLat } from "../client/lib/ferry-boats";
import { SIFERRY_TERMINALS } from "../config/multimodal-hubs";
import { haversineMeters } from "../config/geo";
import { siferrySchedule } from "../src/ferry/siferry-data";
import { nextSiferryDepartures } from "../src/ferry/siferry-schedule";

const line = siferrySchedule.shapes.stgeorge!.map(([lat, lon]): LonLat => [lon, lat]);
const [stGeorge, whitehall] = SIFERRY_TERMINALS;

function boatsAt(iso: string) {
  const now = new Date(iso);
  const from = new Date(now.getTime() - 30 * 60_000);
  const sailings = SIFERRY_TERMINALS.flatMap((t) =>
    nextSiferryDepartures(siferrySchedule, t.stopId, from, 12),
  );
  return ferryBoatsAt(sailings, line, now.getTime());
}

describe("ferry progress", () => {
  it("starts and ends at the slips and never goes backwards", () => {
    expect(ferryProgress(-1)).toBe(0);
    expect(ferryProgress(0)).toBe(0);
    expect(ferryProgress(1)).toBe(1);
    let last = 0;
    for (let i = 1; i <= 1000; i++) {
      const next = ferryProgress(i / 1000);
      expect(next).toBeGreaterThan(last);
      expect(next - last).toBeLessThan(0.0012);
      last = next;
    }
  });
});

describe("ferry boats from the schedule", () => {
  it("shows one boat each way mid-crossing overnight, on opposite headings", () => {
    // Weekend 1:00 AM boats, 12 minutes out.
    const boats = boatsAt("2027-01-09T06:12:00.000Z");
    expect(boats).toHaveLength(2);
    for (const boat of boats) {
      expect(boat.phase).toBe("crossing");
      expect(boat.lat).toBeGreaterThan(40.66);
      expect(boat.lat).toBeLessThan(40.69);
    }
    const north = boats.find((b) => b.departure.stopId === stGeorge!.stopId)!;
    const south = boats.find((b) => b.departure.stopId === whitehall!.stopId)!;
    expect(north.bearing).toBeGreaterThan(20);
    expect(north.bearing).toBeLessThan(60);
    expect(Math.abs(south.bearing - north.bearing)).toBeCloseTo(180, 0);
  });

  it("docks boats at their terminal during the turnaround", () => {
    const boats = boatsAt("2027-01-09T06:27:00.000Z");
    expect(boats).toHaveLength(2);
    for (const boat of boats) {
      expect(boat.phase).toBe("boarding");
      const home = boat.departure.stopId === stGeorge!.stopId ? stGeorge! : whitehall!;
      expect(haversineMeters(boat.lat, boat.lon, home.lat, home.lon)).toBeLessThan(150);
    }
  });

  it("reaches the other terminal at the scheduled arrival, then leaves the map", () => {
    const [sailing] = nextSiferryDepartures(
      siferrySchedule,
      stGeorge!.stopId,
      new Date("2027-01-09T06:00:00.000Z"),
      1,
    );
    const arrives = Date.parse(sailing!.arrivalTime);
    const [boat] = ferryBoatsAt([sailing!], line, arrives - 1000);
    expect(
      haversineMeters(boat!.lat, boat!.lon, whitehall!.lat, whitehall!.lon),
    ).toBeLessThan(150);
    expect(ferryBoatsAt([sailing!], line, arrives)).toEqual([]);
  });

  it("follows the same route when the feed line is stored the other way", () => {
    const now = new Date("2027-01-09T06:12:00.000Z");
    const sailings = nextSiferryDepartures(
      siferrySchedule,
      stGeorge!.stopId,
      new Date("2027-01-09T06:00:00.000Z"),
      1,
    );
    const [a] = ferryBoatsAt(sailings, line, now.getTime());
    const [b] = ferryBoatsAt(sailings, [...line].reverse(), now.getTime());
    expect(b!.lat).toBeCloseTo(a!.lat, 6);
    expect(b!.lon).toBeCloseTo(a!.lon, 6);
  });
});

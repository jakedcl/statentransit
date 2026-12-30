import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { decodeGtfsRt } from "../src/ferry/gtfs-rt-decode";

const rtDir = join(import.meta.dirname, "fixtures/nycferry/rt");

function load(name: string): Uint8Array {
  return new Uint8Array(readFileSync(join(rtDir, name)));
}

describe("NYC Ferry GTFS-RT decoder", () => {
  it("decodes trip updates from the committed protobuf fixture", () => {
    const feed = decodeGtfsRt(load("tripupdate.pb"));
    expect(feed.timestamp).toBeGreaterThan(1_700_000_000);
    expect(feed.tripUpdates.length).toBeGreaterThan(10);
    const sg = feed.tripUpdates.find((tu) => tu.tripId === "3212");
    expect(sg?.stops.some((s) => s.stopId === "23")).toBe(true);
    expect(sg?.vehicleId).toBeTruthy();
    expect(feed.vehicles).toEqual([]);
    expect(feed.alerts).toEqual([]);
  });

  it("decodes vehicle positions including lat/lon", () => {
    const feed = decodeGtfsRt(load("vehicleposition.pb"));
    expect(feed.vehicles.length).toBeGreaterThan(5);
    const withTrip = feed.vehicles.find((v) => v.tripId === "3212");
    expect(withTrip?.lat).toBeGreaterThan(40);
    expect(withTrip?.lon).toBeLessThan(-73);
    expect(feed.tripUpdates).toEqual([]);
  });

  it("decodes alerts with route ids and English text", () => {
    const feed = decodeGtfsRt(load("alert.pb"));
    expect(feed.alerts.length).toBeGreaterThan(0);
    const hunters = feed.alerts.find((a) => a.header.includes("Hunters Point"));
    expect(hunters?.routeIds).toContain("ER");
    expect(hunters?.description).toMatch(/Long Island City/);
    const holiday = feed.alerts.find((a) => a.routeIds.includes("SG"));
    expect(holiday?.header).toMatch(/New Years Day/);
  });

  it("rejects truncated protobuf", () => {
    expect(() => decodeGtfsRt(new Uint8Array([0x0a, 0x05, 0x01]))).toThrow();
  });
});

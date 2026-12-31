import { describe, expect, it } from "vitest";
import { GPS_RECENT_MS, gpsFixIsRecent } from "../client/lib/device-gps";
import {
  pickedSpotIsOld,
  storedLocationForTripPlannerLocate,
  type StoredUserLocation,
} from "../client/lib/user-location";

const NOW = Date.parse("2026-12-31T15:00:00Z");
const row = (minutesAgo: number, extra: Partial<StoredUserLocation> = {}): StoredUserLocation => ({
  lat: 40.6149,
  lon: -74.1345,
  at: new Date(NOW - minutesAgo * 60_000).toISOString(),
  source: "gps",
  ...extra,
});

describe("location age", () => {
  it("trusts a GPS reading only while it is recent", () => {
    const fix = { lat: 40.6, lon: -74.1, accuracyMeters: 20, heading: null, at: NOW };
    expect(gpsFixIsRecent(null, NOW)).toBe(false);
    expect(gpsFixIsRecent(fix, NOW + GPS_RECENT_MS - 1)).toBe(true);
    expect(gpsFixIsRecent(fix, NOW + GPS_RECENT_MS)).toBe(false);
  });

  it("asks about a picked spot after hours, never about GPS or the out-of-area stand-in", () => {
    expect(pickedSpotIsOld(row(60, { source: "custom" }), NOW)).toBe(false);
    expect(pickedSpotIsOld(row(240, { source: "custom" }), NOW)).toBe(true);
    expect(pickedSpotIsOld(row(240, { source: "hub" }), NOW)).toBe(true);
    expect(pickedSpotIsOld(row(240, { source: "hub", outsideServiceArea: true }), NOW)).toBe(false);
    expect(pickedSpotIsOld(row(240), NOW)).toBe(false);
  });

  it("does not start a trip from an old GPS spot", () => {
    expect(storedLocationForTripPlannerLocate(row(1), NOW)).not.toBeNull();
    expect(storedLocationForTripPlannerLocate(row(60), NOW)).toBeNull();
    expect(storedLocationForTripPlannerLocate(row(60, { source: "custom" }), NOW)).not.toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { arrivalIdentityKey } from "../config/arrival-identity";
import {
  dedupeNearbyStopsByRouteSet,
  filterArrivalsForOwners,
  arrivalOwnerStopIds,
} from "../config/nearby-display-dedupe";
describe("nearby display dedupe", () => {
  it("drops a farther stop with the same route set on the same direction", () => {
    const rows = dedupeNearbyStopsByRouteSet(
      [
        { stopId: "near", distanceMeters: 100 },
        { stopId: "far", distanceMeters: 250 },
      ],
      0,
      {
        SIM33: { "0": ["near", "far"], "1": [] },
        SIM7: { "0": ["near", "far"], "1": [] },
      },
    );
    expect(rows.map((r) => r.stopId)).toEqual(["near"]);
  });

  it("keeps a stop when it adds a route the closer one lacks", () => {
    const rows = dedupeNearbyStopsByRouteSet(
      [
        { stopId: "a", distanceMeters: 10 },
        { stopId: "b", distanceMeters: 20 },
      ],
      0,
      {
        SIM7: { "0": ["a"], "1": [] },
        SIM9: { "0": ["a", "b"], "1": [] },
      },
    );
    expect(rows.map((r) => r.stopId)).toEqual(["a", "b"]);
  });

  it("shows each live vehicle only on the nearest stop", () => {
    const owners = arrivalOwnerStopIds(
      [
        { stopId: "near", distanceMeters: 10 },
        { stopId: "far", distanceMeters: 200 },
      ],
      {
        near: {
          arrivals: [
            {
              routeShortName: "SIM7",
              vehicleRef: "bus-1",
              trackingState: "live",
            },
            {
              routeShortName: "SIM7",
              vehicleRef: "bus-2",
              trackingState: "live",
            },
          ],
        },
        far: {
          arrivals: [
            { routeShortName: "SIM7", vehicleRef: "bus-1", trackingState: "live" },
          ],
        },
      },
    );
    const bus1Key = arrivalIdentityKey({
      routeShortName: "SIM7",
      vehicleRef: "bus-1",
      trackingState: "live",
    });
    const bus2Key = arrivalIdentityKey({
      routeShortName: "SIM7",
      vehicleRef: "bus-2",
      trackingState: "live",
    });
    expect(owners.get(bus1Key)).toBe("near");
    expect(owners.get(bus2Key)).toBe("near");
    const farArrivals = filterArrivalsForOwners(
      [{ routeShortName: "SIM7", vehicleRef: "bus-1", trackingState: "live" }],
      "far",
      owners,
    );
    expect(farArrivals).toHaveLength(0);
  });

  it("shows each scheduled trip only on the nearest stop", () => {
    const trip = "CH_D6-Weekday-t1";
    const owners = arrivalOwnerStopIds(
      [
        { stopId: "near", distanceMeters: 10 },
        { stopId: "far", distanceMeters: 200 },
      ],
      {
        near: {
          arrivals: [
            {
              tripId: trip,
              routeShortName: "SIM33",
              trackingState: "scheduled",
            },
          ],
        },
        far: {
          arrivals: [
            {
              tripId: trip,
              routeShortName: "SIM33",
              trackingState: "scheduled",
            },
          ],
        },
      },
    );
    expect(owners.get(`trip:${trip}`)).toBe("near");
    const farArrivals = filterArrivalsForOwners(
      [
        {
          tripId: trip,
          routeShortName: "SIM33",
          trackingState: "scheduled",
        },
      ],
      "far",
      owners,
    );
    expect(farArrivals).toHaveLength(0);
  });

  it("hides scheduled at a far stop when live trip is shown at the nearer stop", () => {
    const trip = "CH_D6-Weekday-SDon-073500_MISC_172";
    const owners = arrivalOwnerStopIds(
      [
        { stopId: "near", distanceMeters: 10 },
        { stopId: "far", distanceMeters: 200 },
      ],
      {
        near: {
          arrivals: [
            {
              tripId: `MTA NYCT_${trip}`,
              vehicleRef: "v1",
              routeShortName: "SIM33",
              trackingState: "live",
            },
          ],
        },
        far: {
          arrivals: [
            {
              tripId: trip,
              routeShortName: "SIM33",
              trackingState: "scheduled",
            },
          ],
        },
      },
    );
    expect(owners.get(`trip:${trip}`)).toBe("near");
    const farArrivals = filterArrivalsForOwners(
      [
        {
          tripId: trip,
          routeShortName: "SIM33",
          trackingState: "scheduled",
        },
      ],
      "far",
      owners,
    );
    expect(farArrivals).toHaveLength(0);
  });
});
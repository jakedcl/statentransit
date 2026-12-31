import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  bindDepartures,
  buildNet,
  departures,
  plan,
  type RawNet,
} from "../shared/planner/index.ts";
import { simbusPlannerConfig } from "../config/planner.ts";
import { dayStart } from "../shared/planner/time.ts";
import { createSimLiveAdapter, type PlanLiveIndex } from "../client/lib/plan-live.ts";
import type { StopArrival, StopMonitoringPayload } from "../client/lib/types.ts";

const raw = JSON.parse(readFileSync("test/fixtures/planner-net.json", "utf8")) as RawNet;
const net = buildNet(raw, simbusPlannerConfig.regionOf);
const TZ = simbusPlannerConfig.timeZone;
const day = dayStart("20270105", TZ);
const atMin = (minutes: number) => day + minutes * 60_000;

function arrival(partial: Partial<StopArrival> & Pick<StopArrival, "routeShortName">): StopArrival {
  return {
    lineRef: partial.routeShortName,
    destinationName: "Midtown",
    expectedArrivalTime: null,
    aimedArrivalTime: null,
    minutesAway: null,
    distanceFromStopMeters: null,
    numberOfStopsAway: null,
    proximityText: null,
    occupancy: null,
    trackingState: "live",
    vehicleRecordedAtTime: null,
    vehicleRef: "MTA NYCT_100",
    tripId: null,
    schedulePunctuality: null,
    scheduleDeltaMinutes: null,
    observationAgeSeconds: 5,
    directionId: 0,
    ...partial,
  };
}

function payload(
  stopCode: string,
  arrivals: StopArrival[],
  canceledTripIds: string[] = [],
): StopMonitoringPayload {
  return {
    stopCode,
    responseTimestamp: new Date(atMin(420)).toISOString(),
    fetchedAt: new Date(atMin(420)).toISOString(),
    arrivals,
    alerts: [],
    canceledTripIds,
  };
}

function index(stops: Record<string, StopMonitoringPayload | null>): PlanLiveIndex {
  return { fetchedAt: atMin(419), stops };
}

function liveDeps(stops: Record<string, StopMonitoringPayload | null>) {
  const adapter = createSimLiveAdapter(net, index(stops), TZ);
  return bindDepartures(net, adapter, TZ);
}

describe("SIM live adapter", () => {
  it("uses an on-time live bus and labels it live", () => {
    const iso = new Date(atMin(420)).toISOString();
    const list = departures(
      net,
      createSimLiveAdapter(
        net,
        index({
          "202097": payload("202097", [
            arrival({
              routeShortName: "SIM4",
              tripId: "MTA NYCT_SIM4-0700",
              expectedArrivalTime: iso,
              vehicleRef: "MTA NYCT_11",
            }),
          ]),
        }),
        TZ,
      ),
      TZ,
      "202097",
      atMin(400),
      atMin(450),
    );
    const first = list.find((row) => row.live);
    expect(first?.at).toBe(atMin(420));
    expect(first?.ref).toBe("MTA NYCT_11");
    expect(list.filter((row) => row.ref === "MTA NYCT_11")).toHaveLength(1);
  });

  it("keeps a bus that is 20 minutes late", () => {
    const iso = new Date(atMin(440)).toISOString();
    const list = departures(
      net,
      createSimLiveAdapter(
        net,
        index({
          "202097": payload("202097", [
            arrival({
              routeShortName: "SIM4",
              tripId: "SIM4-0700",
              expectedArrivalTime: iso,
              vehicleRef: "MTA NYCT_20",
            }),
          ]),
        }),
        TZ,
      ),
      TZ,
      "202097",
      atMin(430),
      atMin(450),
    );
    expect(list.some((row) => row.live && row.late === 20 && row.at === atMin(440))).toBe(true);
  });

  it("uses an early live time", () => {
    const iso = new Date(atMin(418)).toISOString();
    const list = departures(
      net,
      createSimLiveAdapter(
        net,
        index({
          "202097": payload("202097", [
            arrival({
              routeShortName: "SIM4",
              tripId: "SIM4-0700",
              expectedArrivalTime: iso,
              vehicleRef: "MTA NYCT_18",
            }),
          ]),
        }),
        TZ,
      ),
      TZ,
      "202097",
      atMin(400),
      atMin(450),
    );
    expect(list.some((row) => row.live && row.at === atMin(418) && row.late === -2)).toBe(true);
  });

  it("drops a canceled trip from canceledTripIds", () => {
    const list = departures(
      net,
      createSimLiveAdapter(
        net,
        index({
          "202097": payload("202097", [], ["MTA NYCT_SIM4-0700"]),
        }),
        TZ,
      ),
      TZ,
      "202097",
      atMin(400),
      atMin(450),
    );
    expect(list.some((row) => row.canceled)).toBe(true);
    const result = plan(
      net,
      liveDeps({ "202097": payload("202097", [], ["SIM4-0700"]) }),
      simbusPlannerConfig,
      net.stops.get("202097")!,
      net.stops.get("401851")!,
      atMin(410),
    );
    expect(result.trips.every((trip) => trip.legs[0]?.departure.at !== atMin(420))).toBe(true);
    expect(result.trips[0]?.legs[0]?.departure.at).toBe(atMin(440));
  });

  it("treats stale and not_monitored rows as scheduled", () => {
    const iso = new Date(atMin(425)).toISOString();
    const list = departures(
      net,
      createSimLiveAdapter(
        net,
        index({
          "202097": payload("202097", [
            arrival({
              routeShortName: "SIM4",
              tripId: "SIM4-0700",
              expectedArrivalTime: iso,
              trackingState: "stale",
              vehicleRef: "MTA NYCT_25",
            }),
            arrival({
              routeShortName: "SIM4",
              tripId: "SIM4-0720",
              expectedArrivalTime: new Date(atMin(441)).toISOString(),
              trackingState: "not_monitored",
              vehicleRef: "MTA NYCT_26",
            }),
          ]),
        }),
        TZ,
      ),
      TZ,
      "202097",
      atMin(400),
      atMin(450),
    );
    expect(list.every((row) => !row.live)).toBe(true);
    expect(list.map((row) => row.at)).toEqual([atMin(420), atMin(420), atMin(440), atMin(440)]);
  });

  it("shows an unmatched live bus only when every pattern agrees on the drop-off", () => {
    const iso = new Date(atMin(430)).toISOString();
    const agreed = departures(
      net,
      createSimLiveAdapter(
        net,
        index({
          "202097": payload("202097", [
            arrival({
              routeShortName: "SIM4",
              tripId: "SIM4-UNMATCHED",
              expectedArrivalTime: iso,
              vehicleRef: "MTA NYCT_30",
            }),
          ]),
        }),
        TZ,
      ),
      TZ,
      "202097",
      atMin(400),
      atMin(450),
    );
    expect(agreed.some((row) => row.live && row.ref === "MTA NYCT_30")).toBe(true);

    const split = buildNet(
      {
        ...raw,
        stops: {
          ...raw.stops,
          "499999": { name: "Other", lat: 40.75, lon: -73.98, mode: "bus" },
        },
        patterns: [
          ...raw.patterns,
          {
            route: "SIM4",
            dir: "0",
            sign: "Other",
            stops: ["202097", "499999"],
            profiles: [[0, 40]],
            trips: [[0, 500, 0, "SIM4-OTHER"]],
            noExit: [0],
            noBoard: [1],
          },
        ],
      },
      simbusPlannerConfig.regionOf,
    );
    const disagreed = departures(
      split,
      createSimLiveAdapter(
        split,
        index({
          "202097": payload("202097", [
            arrival({
              routeShortName: "SIM4",
              tripId: "SIM4-UNMATCHED",
              expectedArrivalTime: iso,
              vehicleRef: "MTA NYCT_31",
            }),
          ]),
        }),
        TZ,
      ),
      TZ,
      "202097",
      atMin(400),
      atMin(450),
    );
    expect(disagreed.some((row) => row.ref === "MTA NYCT_31")).toBe(false);
  });

  it("matches by route, direction and time within 3 minutes when trip ids differ", () => {
    const iso = new Date(atMin(422)).toISOString();
    const list = departures(
      net,
      createSimLiveAdapter(
        net,
        index({
          "202097": payload("202097", [
            arrival({
              routeShortName: "SIM4",
              tripId: null,
              expectedArrivalTime: iso,
              vehicleRef: "MTA NYCT_22",
            }),
          ]),
        }),
        TZ,
      ),
      TZ,
      "202097",
      atMin(400),
      atMin(450),
    );
    expect(list.some((row) => row.live && row.at === atMin(422))).toBe(true);
    expect(list.filter((row) => row.ref === "MTA NYCT_22")).toHaveLength(1);
  });
});

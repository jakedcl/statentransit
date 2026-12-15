import { describe, expect, it } from "vitest";
import { mergeMonitoringBatch } from "../client/lib/monitoring-merge";
import type { StopMonitoringPayload } from "../client/lib/types";

const payload = (stopCode: string): StopMonitoringPayload => ({
  stopCode,
  responseTimestamp: "",
  fetchedAt: "",
  arrivals: [
    {
      routeShortName: "SIM3C",
      directionId: 0,
      destinationName: "Manhattan",
      minutesAway: 5,
      trackingState: "live",
    },
  ],
  alerts: [],
});

describe("mergeMonitoringBatch", () => {
  it("applies null when there is no prior row", () => {
    const out = mergeMonitoringBatch({}, { "200535": null });
    expect(out["200535"]).toBeNull();
  });

  it("overwrites with null when retain is off", () => {
    const prev = { "200535": payload("200535") };
    const out = mergeMonitoringBatch(prev, { "200535": null });
    expect(out["200535"]).toBeNull();
  });

  it("keeps prior data when retain is on and batch is null", () => {
    const prev = { "200535": payload("200535") };
    const out = mergeMonitoringBatch(prev, { "200535": null }, { retainExistingOnNull: true });
    expect(out["200535"]).toEqual(prev["200535"]);
  });

  it("still applies fresh payloads when retain is on", () => {
    const prev = { "200535": payload("200535") };
    const next = payload("200535");
    next.arrivals[0].minutesAway = 2;
    const out = mergeMonitoringBatch(prev, { "200535": next }, { retainExistingOnNull: true });
    expect(out["200535"]?.arrivals[0].minutesAway).toBe(2);
  });
});
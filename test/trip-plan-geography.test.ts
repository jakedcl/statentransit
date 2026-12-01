import { describe, expect, it } from "vitest";
import { findTripPlanCandidates } from "../config/trip-planner";
import { gtfsSchedule } from "../src/gtfs/schedule-data";

describe("trip plan geography", () => {
  it("finds city-to-SI options for typical corridor stops", () => {
    const hits = findTripPlanCandidates(
      gtfsSchedule,
      40.7527,
      -73.9772,
      40.6149,
      -74.1345,
      {},
    );
    expect(hits.length).toBeGreaterThan(0);
  });

  it("may return none when destination is far from SIM alight stops", () => {
    const hits = findTripPlanCandidates(
      gtfsSchedule,
      40.7527,
      -73.9772,
      40.6437,
      -74.0736,
      {},
    );
    expect(hits.length).toBe(0);
  });
});
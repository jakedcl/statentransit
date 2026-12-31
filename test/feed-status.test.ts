import { afterEach, describe, expect, it } from "vitest";
import {
  feedOutageMessages,
  noteAlertsPayload,
  noteNycFerryRealtime,
  noteStopMonitoring,
  noteVehicleFeed,
  resetFeedStatus,
} from "../client/lib/feed-status";

afterEach(() => resetFeedStatus());

describe("feed status notices", () => {
  it("names the MTA arrivals outage and prefers it over positions", () => {
    noteStopMonitoring([{ live: "unavailable" } as never]);
    noteVehicleFeed("operator_failed");
    expect(feedOutageMessages()).toEqual([
      "Live MTA bus times are down. Showing the schedule.",
    ]);
  });

  it("names a positions-only outage", () => {
    noteVehicleFeed("operator_failed");
    expect(feedOutageMessages()).toEqual([
      "Live bus locations are down. Arrival times still work.",
    ]);
  });

  it("names NYC Ferry live and alert failures from agency config", () => {
    noteNycFerryRealtime("unavailable");
    noteAlertsPayload({ fetchedAt: null, alerts: [], failed: ["mta-nyct-sim", "nyc-ferry"] });
    expect(feedOutageMessages()).toEqual([
      "Live NYC Ferry times are down. Showing the schedule.",
      "Couldn't load service alerts from SIM and NYC Ferry.",
    ]);
  });

  it("clears a notice on the next good poll", () => {
    noteStopMonitoring([{ live: "unavailable" } as never]);
    noteStopMonitoring([{ arrivals: [] } as never]);
    noteVehicleFeed("ok");
    noteNycFerryRealtime("ok");
    noteAlertsPayload({ fetchedAt: "2026-12-31T00:00:00.000Z", alerts: [], failed: [] });
    expect(feedOutageMessages()).toEqual([]);
  });
});

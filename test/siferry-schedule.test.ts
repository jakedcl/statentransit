import { describe, expect, it } from "vitest";
import {
  parseNamespacedStopId,
  stopIdsCollide,
  tryParseNamespacedStopId,
} from "../src/gtfs/agency-types";
import { siferrySchedule } from "../src/ferry/siferry-data";
import { nextSiferryDepartures } from "../src/ferry/siferry-schedule";
import { siferryGeoPayload } from "../src/ferry/siferry-geo";

function nyWall(isoLocal: string): Date {
  // Interpret YYYY-MM-DDTHH:MM as America/New_York wall time via a known offset probe.
  const guess = new Date(`${isoLocal}:00-05:00`);
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  // Walk nearby UTC offsets; EST/EDT only.
  for (const offset of ["-05:00", "-04:00"]) {
    const d = new Date(`${isoLocal}:00${offset}`);
    const parts = Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
    const stamp = `${parts.year}-${parts.month}-${parts.day}T${parts.hour === "24" ? "00" : parts.hour}:${parts.minute}`;
    if (stamp === isoLocal) return d;
  }
  return guess;
}

function clocks(deps: ReturnType<typeof nextSiferryDepartures>): string[] {
  return deps.map((d) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(d.departureTime)),
  );
}

describe("SI Ferry namespaced ids", () => {
  it("does not collide ferry terminals with MTA numeric stops", () => {
    expect(parseNamespacedStopId("sif:stgeorge")).toEqual({
      agencyId: "nyc-dot-siferry",
      localStopId: "stgeorge",
    });
    expect(stopIdsCollide("200535", "sif:stgeorge")).toBe(false);
    expect(stopIdsCollide("sif:stgeorge", "sif:whitehall")).toBe(false);
    expect(tryParseNamespacedStopId("stgeorge")).toBeNull();
    expect(siferrySchedule.terminals.every((t) => t.stopId.startsWith("sif:"))).toBe(true);
  });
});

describe("SI Ferry departure calculator", () => {
  it("returns weekday morning boats from St. George", () => {
    // Wednesday 2026-12-30 is a weekday.
    const deps = nextSiferryDepartures(
      siferrySchedule,
      "sif:stgeorge",
      nyWall("2026-12-30T07:10"),
      6,
    );
    expect(clocks(deps)).toEqual([
      "7:15 AM",
      "7:30 AM",
      "7:45 AM",
      "8:00 AM",
      "8:15 AM",
      "8:30 AM",
    ]);
    expect(deps.every((d) => d.serviceId === "weekday")).toBe(true);
    expect(deps[0]?.destinationStopId).toBe("sif:whitehall");
  });

  it("returns weekend half-hour service", () => {
    // Saturday 2027-01-02.
    const deps = nextSiferryDepartures(
      siferrySchedule,
      "sif:whitehall",
      nyWall("2027-01-02T10:05"),
      4,
    );
    expect(clocks(deps)).toEqual(["10:30 AM", "11:00 AM", "11:30 AM", "12:00 PM"]);
    expect(deps.every((d) => d.serviceId === "weekend")).toBe(true);
    expect(deps[0]?.destinationStopId).toBe("sif:stgeorge");
  });

  it("uses holiday service on Christmas and weekend-like times", () => {
    // Friday 2026-12-25 is a listed holiday (weekday service removed).
    const deps = nextSiferryDepartures(
      siferrySchedule,
      "sif:stgeorge",
      nyWall("2026-12-25T07:10"),
      4,
    );
    expect(clocks(deps)).toEqual(["7:30 AM", "8:00 AM", "8:30 AM", "9:00 AM"]);
    expect(deps.every((d) => d.serviceId === "holiday")).toBe(true);
  });

  it("rolls overnight from Friday holiday into Saturday weekend", () => {
    // 2027-01-01 is New Year's Day (holiday); the next calendar day is Saturday.
    const deps = nextSiferryDepartures(
      siferrySchedule,
      "sif:stgeorge",
      nyWall("2027-01-01T23:40"),
      4,
    );
    expect(clocks(deps)).toEqual(["12:00 AM", "12:30 AM", "1:00 AM", "1:30 AM"]);
    expect(deps[0]?.serviceDate).toBe("20270102");
    expect(deps[0]?.serviceId).toBe("weekend");
    expect(deps.map((d) => d.serviceId)).toEqual([
      "weekend",
      "weekend",
      "weekend",
      "weekend",
    ]);
  });

  it("rolls Christmas night holiday service into Saturday weekend", () => {
    // Christmas 2026 is Friday holiday; Saturday 00:00 is weekend.
    const deps = nextSiferryDepartures(
      siferrySchedule,
      "sif:whitehall",
      nyWall("2026-12-25T23:45"),
      3,
    );
    expect(deps[0]?.serviceDate).toBe("20261226");
    expect(deps[0]?.serviceId).toBe("weekend");
    expect(clocks(deps)[0]).toBe("12:00 AM");
  });
});

describe("SI Ferry geo payload", () => {
  it("nests terminals and the route line under the ferry agency", () => {
    const geo = siferryGeoPayload(siferrySchedule);
    const ferry = geo["nyc-dot-siferry"];
    expect(ferry?.stops["sif:stgeorge"]?.name).toMatch(/St\. George/);
    expect(ferry?.stops["sif:whitehall"]?.name).toMatch(/Whitehall/);
    expect(ferry?.lines.SIF?.length).toBeGreaterThan(2);
    expect(ferry?.stops["200535"]).toBeUndefined();
  });
});

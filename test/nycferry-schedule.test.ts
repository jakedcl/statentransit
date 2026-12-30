import { describe, expect, it } from "vitest";
import { nycferrySchedule } from "../src/ferry/nyc-ferry-data";
import { nycferryGeoPayload } from "../src/ferry/nyc-ferry-geo";
import {
  nextNycFerryDepartures,
  nycferryStop,
} from "../src/ferry/nyc-ferry-schedule";
import { parseNamespacedStopId, stopIdsCollide } from "../src/gtfs/agency-types";

function nyWall(isoLocal: string): Date {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  for (const offset of ["-05:00", "-04:00"]) {
    const d = new Date(`${isoLocal}:00${offset}`);
    const parts = Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
    const stamp = `${parts.year}-${parts.month}-${parts.day}T${parts.hour === "24" ? "00" : parts.hour}:${parts.minute}`;
    if (stamp === isoLocal) return d;
  }
  return new Date(`${isoLocal}:00-05:00`);
}

function clocks(deps: ReturnType<typeof nextNycFerryDepartures>): string[] {
  return deps.map((d) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(d.departureTime)),
  );
}

describe("NYC Ferry schedule", () => {
  it("namespaces St. George and does not collide with MTA or SI Ferry ids", () => {
    expect(parseNamespacedStopId("nycf:137")).toEqual({
      agencyId: "nyc-ferry",
      localStopId: "137",
    });
    expect(stopIdsCollide("nycf:137", "sif:stgeorge")).toBe(false);
    expect(stopIdsCollide("nycf:137", "200535")).toBe(false);
    expect(nycferryStop(nycferrySchedule, "nycf:137")?.name).toMatch(/St\. George/);
    expect(nycferryStop(nycferrySchedule, "nycf:136")?.name).toMatch(/Vesey/);
    expect(nycferryStop(nycferrySchedule, "nycf:138")?.name).toMatch(/Pier 79/);
  });

  it("returns weekday St. George departures in both directions", () => {
    const deps = nextNycFerryDepartures(
      nycferrySchedule,
      "nycf:137",
      nyWall("2026-12-30T07:10"),
      4,
    );
    expect(clocks(deps)).toEqual(["7:30 AM", "7:36 AM", "8:06 AM", "8:13 AM"]);
    expect(deps.map((d) => d.destinationStopId)).toEqual([
      "nycf:87",
      "nycf:138",
      "nycf:87",
      "nycf:138",
    ]);
    expect(deps.every((d) => d.routeId === "SG")).toBe(true);
  });

  it("filters St. George boats by destination landing", () => {
    const deps = nextNycFerryDepartures(
      nycferrySchedule,
      "nycf:137",
      nyWall("2026-12-30T07:10"),
      3,
      "nycf:138",
    );
    expect(clocks(deps)).toEqual(["7:36 AM", "8:13 AM", "8:45 AM"]);
    expect(deps.every((d) => d.destinationStopId === "nycf:138")).toBe(true);
  });

  it("uses weekend service on Saturday", () => {
    const deps = nextNycFerryDepartures(
      nycferrySchedule,
      "nycf:137",
      nyWall("2027-01-02T09:00"),
      2,
    );
    expect(clocks(deps)).toEqual(["9:30 AM", "9:41 AM"]);
  });
});

describe("NYC Ferry geo payload", () => {
  it("nests landings and route lines under nyc-ferry", () => {
    const geo = nycferryGeoPayload(nycferrySchedule);
    const ferry = geo["nyc-ferry"];
    expect(ferry?.stops["nycf:137"]?.name).toMatch(/St\. George/);
    expect(ferry?.stops["nycf:136"]?.name).toMatch(/Battery Park City/);
    expect(ferry?.stops["nycf:138"]?.name).toMatch(/Pier 79/);
    expect(ferry?.lines.SG?.length).toBeGreaterThan(2);
    expect(ferry?.stops["nycf:137"]?.routeIds).toEqual(["SG"]);
    expect(ferry?.stops["nycf:87"]?.routeIds?.length).toBeGreaterThan(1);
    expect(ferry?.stops["200535"]).toBeUndefined();
  });
});

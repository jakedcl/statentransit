import { describe, expect, it } from "vitest";
import { pathEngine, pathSchedule } from "../src/path/path-data";
import { pathGeoPayload } from "../src/path/path-geo";
import {
  nextPathDepartures,
  pathStation,
  secondsToGtfsTime,
} from "../src/path/path-schedule";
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

function clocks(deps: ReturnType<typeof nextPathDepartures>): string[] {
  return deps.map((d) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(d.departureTime)),
  );
}

describe("PATH namespaced ids", () => {
  it("resolves station, short code, and platform ids without colliding", () => {
    expect(parseNamespacedStopId("path:place_WTC")).toEqual({
      agencyId: "path",
      localStopId: "place_WTC",
    });
    expect(stopIdsCollide("path:place_WTC", "200535")).toBe(false);
    expect(stopIdsCollide("path:place_WTC", "sif:stgeorge")).toBe(false);
    expect(pathStation(pathSchedule, "path:place_WTC")?.name).toBe("World Trade Center");
    expect(pathStation(pathSchedule, "path:WTC")?.stopId).toBe("path:place_WTC");
    expect(pathStation(pathSchedule, "path:781747")?.stopId).toBe("path:place_WTC");
    expect(pathStation(pathSchedule, "path:JSQ")?.name).toBe("Journal Square");
    expect(pathStation(pathSchedule, "path:33S")?.name).toBe("33rd Street");
  });
});

describe("PATH compact times", () => {
  it("round-trips overnight seconds past 24:00", () => {
    expect(secondsToGtfsTime(24 * 3600 + 30 * 60)).toBe("24:30:00");
  });
});

describe("PATH departure calculator", () => {
  it("returns weekday WTC trains toward Newark on the published clocks", () => {
    // Tuesday 2027-01-05 uses regular Weekday-16 service.
    const deps = nextPathDepartures(
      pathSchedule,
      "path:place_WTC",
      nyWall("2027-01-05T07:50"),
      4,
      "path:NWK",
      null,
      pathEngine,
    );
    expect(clocks(deps)).toEqual(["7:54 AM", "7:59 AM", "8:04 AM", "8:09 AM"]);
    expect(deps.every((d) => d.headsign === "Newark")).toBe(true);
    expect(deps.every((d) => d.destinationStopId === "path:place_NWK")).toBe(true);
    expect(deps.every((d) => d.routeId === "RED")).toBe(true);
  });

  it("filters WTC departures by Hoboken headsign", () => {
    const deps = nextPathDepartures(
      pathSchedule,
      "path:WTC",
      nyWall("2027-01-05T07:50"),
      3,
      null,
      "Hoboken",
      pathEngine,
    );
    expect(clocks(deps)).toEqual(["7:53 AM", "7:59 AM", "8:05 AM"]);
    expect(deps.every((d) => d.headsign === "Hoboken")).toBe(true);
    expect(deps.every((d) => d.routeId === "GRE")).toBe(true);
  });

  it("keeps overnight 24:30 service on the previous weekday after midnight", () => {
    const deps = nextPathDepartures(
      pathSchedule,
      "path:WTC",
      nyWall("2027-01-06T00:10"),
      2,
      null,
      "Newark",
      pathEngine,
    );
    expect(clocks(deps)[0]).toBe("12:30 AM");
    expect(deps[0]?.serviceDate).toBe("20270105");
    expect(deps[0]?.headsign).toBe("Newark");
  });

  it("uses Saturday service on the weekend", () => {
    const deps = nextPathDepartures(
      pathSchedule,
      "path:WTC",
      nyWall("2027-01-09T12:00"),
      2,
      null,
      "Newark",
      pathEngine,
    );
    expect(clocks(deps)).toEqual(["12:07 PM", "12:27 PM"]);
    expect(deps.every((d) => d.serviceId === "26D-AllLines-Saturday-01")).toBe(true);
  });

  it("uses Christmas holiday services instead of regular weekday", () => {
    const deps = nextPathDepartures(
      pathSchedule,
      "path:WTC",
      nyWall("2026-12-25T07:50"),
      3,
      null,
      "Newark",
      pathEngine,
    );
    expect(deps.length).toBe(3);
    expect(deps.every((d) => d.serviceId.includes("Weekday-13"))).toBe(true);
    expect(clocks(deps)).not.toEqual(["7:54 AM", "7:59 AM", "8:04 AM"]);
  });

  it("omits skip-stop platforms from 9th Street overnight pickups", () => {
    const skipped = new Set(
      (pathSchedule.trips["26D-AllLines-Weekday-16"] ?? [])
        .filter((trip) => {
          const pattern = pathSchedule.patterns[trip.p];
          const idx = pattern?.stops.indexOf("place_09S") ?? -1;
          return idx >= 0 && (trip.skip ?? []).includes(idx);
        })
        .map((trip) => trip.id),
    );
    expect(skipped.size).toBeGreaterThan(0);
    const deps = nextPathDepartures(
      pathSchedule,
      "path:place_09S",
      nyWall("2027-01-05T00:20"),
      12,
      null,
      "Journal Square",
      pathEngine,
    );
    expect(deps.every((d) => d.headsign === "Journal Square")).toBe(true);
    expect(deps.every((d) => !skipped.has(d.tripId))).toBe(true);
  });

  it("serves 33rd Street, Hoboken, Journal Square, and Newark stations", () => {
    const at = nyWall("2027-01-05T08:00");
    expect(nextPathDepartures(pathSchedule, "path:33S", at, 1, null, null, pathEngine)).toHaveLength(
      1,
    );
    expect(nextPathDepartures(pathSchedule, "path:HOB", at, 1, null, null, pathEngine)).toHaveLength(
      1,
    );
    expect(nextPathDepartures(pathSchedule, "path:JSQ", at, 1, null, null, pathEngine)).toHaveLength(
      1,
    );
    expect(nextPathDepartures(pathSchedule, "path:NWK", at, 1, null, null, pathEngine)).toHaveLength(
      1,
    );
  });
});

describe("PATH geo payload", () => {
  it("nests stations and route lines under path", () => {
    const geo = pathGeoPayload(pathSchedule);
    const path = geo.path;
    expect(path?.stops["path:place_WTC"]?.name).toBe("World Trade Center");
    expect(path?.stops["path:place_33S"]?.name).toBe("33rd Street");
    expect(path?.stops["path:place_HOB"]?.name).toBe("Hoboken");
    expect(path?.stops["path:place_JSQ"]?.name).toBe("Journal Square");
    expect(path?.stops["path:place_NWK"]?.name).toBe("Newark");
    expect(path?.lines.RED?.length).toBeGreaterThan(2);
    expect(path?.lines.GRE?.length).toBeGreaterThan(2);
    expect(path?.stops["200535"]).toBeUndefined();
  });
});

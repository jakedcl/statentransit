import { describe, expect, it } from "vitest";
import {
  DEFAULT_AGENCY_ID,
  agencyIdForMapReveal,
  agencyShownOnMap,
  defaultMapAgencyToggles,
  getAgency,
  getDefaultAgency,
  listAgencyDefs,
  listEnabledAgencies,
  listEnabledPublicAgencies,
} from "../config/agencies";
import {
  formatLineRef,
  formatNamespacedStopId,
  isRouteInAgencyScope,
  parseNamespacedStopId,
  stopIdsCollide,
  tryParseNamespacedStopId,
} from "../src/gtfs/agency-types";

describe("agency registry", () => {
  it("enables MTA SIM, the Staten Island Ferry, and NYC Ferry", () => {
    expect(getDefaultAgency().id).toBe(DEFAULT_AGENCY_ID);
    expect(listEnabledAgencies().map((a) => a.id)).toEqual([
      DEFAULT_AGENCY_ID,
      "nyc-dot-siferry",
      "nyc-ferry",
    ]);
    const ferry = getAgency("nyc-dot-siferry");
    expect(ferry.enabled).toBe(true);
    expect(ferry.stopIdPrefix).toBe("sif:");
    expect(getAgency("nyc-ferry").enabled).toBe(true);
    expect(getAgency("nyc-ferry").stopIdPrefix).toBe("nycf:");
    expect(listEnabledPublicAgencies()).toEqual([
      {
        id: DEFAULT_AGENCY_ID,
        name: "SIM",
        mode: "bus",
        attribution: "MTA Bus Time",
        fareNote: null,
      },
      {
        id: "nyc-dot-siferry",
        name: "SI Ferry",
        mode: "ferry",
        attribution: "NYC DOT",
        fareNote: "Free",
      },
      {
        id: "nyc-ferry",
        name: "NYC Ferry",
        mode: "ferry",
        attribution: "NYC Ferry / Connexionz",
        fareNote: "$5.00",
      },
    ]);
  });

  it("gives every agency attribution and its own live rate-limit budget", () => {
    for (const agency of listAgencyDefs()) {
      expect(agency.attribution.length).toBeGreaterThan(0);
      expect(agency.liveRateLimitPerMinute).toBeGreaterThan(0);
    }
    expect(getDefaultAgency().liveRateLimitPerMinute).toBe(180);
  });

  it("registers future agencies with distinct stop prefixes", () => {
    const prefixes = listAgencyDefs().map((a) => a.stopIdPrefix);
    expect(new Set(prefixes).size).toBe(prefixes.length);
  });
});

describe("map presence", () => {
  it("keeps NYC Ferry off until its toggle is on, and still reveals a deep link", () => {
    const defaults = defaultMapAgencyToggles();
    expect(defaults).toEqual({ showFerry: true, showNycFerry: false });
    expect(agencyShownOnMap("mta-nyct-sim", defaults)).toBe(true);
    expect(agencyShownOnMap("nyc-dot-siferry", defaults)).toBe(true);
    expect(agencyShownOnMap("nyc-ferry", defaults)).toBe(false);
    expect(agencyShownOnMap("nyc-ferry", { ...defaults, showNycFerry: true })).toBe(true);
    expect(agencyShownOnMap("nyc-ferry", defaults, agencyIdForMapReveal("nycf:137", false))).toBe(
      true,
    );
    expect(agencyShownOnMap("nyc-ferry", defaults, agencyIdForMapReveal(null, true))).toBe(true);
    expect(agencyShownOnMap("nyc-dot-siferry", { showFerry: false, showNycFerry: false })).toBe(
      false,
    );
    expect(
      agencyShownOnMap(
        "nyc-dot-siferry",
        { showFerry: false, showNycFerry: false },
        agencyIdForMapReveal("sif:stgeorge", false),
      ),
    ).toBe(true);
  });
});

describe("namespaced stop ids", () => {
  it("keeps MTA SIM stops as bare numerics", () => {
    expect(formatNamespacedStopId(DEFAULT_AGENCY_ID, "200535")).toBe("200535");
    expect(parseNamespacedStopId("200535")).toEqual({
      agencyId: DEFAULT_AGENCY_ID,
      localStopId: "200535",
    });
  });

  it("never collides ferry string ids with MTA numerics", () => {
    const mta = parseNamespacedStopId("200535");
    const ferry = parseNamespacedStopId("sif:stgeorge");
    expect(mta.localStopId).not.toBe(ferry.localStopId);
    expect(stopIdsCollide("200535", "sif:stgeorge")).toBe(false);
    expect(tryParseNamespacedStopId("stgeorge")).toBeNull();
  });

  it("parses prefixed ferry and NYC Ferry stops", () => {
    expect(parseNamespacedStopId("sif:stgeorge")).toEqual({
      agencyId: "nyc-dot-siferry",
      localStopId: "stgeorge",
    });
    expect(parseNamespacedStopId("nycf:137")).toEqual({
      agencyId: "nyc-ferry",
      localStopId: "137",
    });
  });
});

describe("route scope by agency", () => {
  it("scopes SIM routes on the default agency only", () => {
    expect(isRouteInAgencyScope("SIM3C")).toBe(true);
    expect(isRouteInAgencyScope("M23-SBS")).toBe(false);
    expect(isRouteInAgencyScope("SIM3C", "nyc-dot-siferry")).toBe(false);
  });

  it("builds LineRef strings from agency prefixes", () => {
    expect(formatLineRef(DEFAULT_AGENCY_ID, "SIM3C")).toBe("MTA NYCT_SIM3C");
    expect(formatLineRef("nyc-dot-siferry", "SIF")).toBe("SIF");
  });
});
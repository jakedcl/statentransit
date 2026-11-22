import { describe, expect, it } from "vitest";
import {
  filterAlertsForRoutes,
  parseGtfsBusAlerts,
} from "../src/mta/gtfs-alerts";

const sample = {
  entity: [
    {
      id: "lmm:planned_work:36730",
      alert: {
        active_period: [{ start: 1 }],
        informed_entity: [
          { route_id: "SIM33C" },
          { route_id: "SIM4C" },
        ],
        header_text: {
          translation: [
            {
              text: "SIM33C stops above W 23rd St will be closed",
              language: "en",
            },
          ],
        },
      },
    },
    {
      id: "lmm:alert:bx",
      alert: {
        active_period: [{ start: 1 }],
        informed_entity: [{ route_id: "BX34" }],
        header_text: {
          translation: [{ text: "Bx34 detour", language: "en" }],
        },
      },
    },
  ],
};

describe("parseGtfsBusAlerts", () => {
  it("extracts plain summaries and route ids", () => {
    const alerts = parseGtfsBusAlerts(sample);
    expect(alerts.some((a) => a.summary.includes("SIM33C"))).toBe(true);
    expect(alerts.find((a) => a.situationId.includes("36730"))?.affectedLineRefs)
      .toContain("SIM33C");
  });
});

describe("filterAlertsForRoutes", () => {
  it("keeps alerts affecting requested routes", () => {
    const all = parseGtfsBusAlerts(sample);
    const filtered = filterAlertsForRoutes(all, ["SIM33C", "SIM3C"]);
    expect(filtered.length).toBe(1);
    expect(filtered[0]?.affectedLineRefs).toContain("SIM33C");
  });
});
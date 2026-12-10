import { describe, expect, it } from "vitest";
import {
  dedupeAlertsBySummary,
  normalizeAlertSummaryForDedupe,
} from "../client/lib/alert-display";

describe("normalizeAlertSummaryForDedupe", () => {
  it("unifies spacing after semicolons", () => {
    expect(normalizeAlertSummaryForDedupe("closed;Buses will stop")).toBe(
      "closed; Buses will stop",
    );
    expect(normalizeAlertSummaryForDedupe("closed;  Buses will stop")).toBe(
      "closed; Buses will stop",
    );
  });
});

describe("dedupeAlertsBySummary", () => {
  it("keeps first alert per normalized summary", () => {
    const alerts = [
      { situationId: "1", summary: "Delay  on   route" },
      { situationId: "2", summary: "Delay on route" },
      { situationId: "3", summary: "Other" },
    ];
    const out = dedupeAlertsBySummary(alerts);
    expect(out.map((a) => a.situationId)).toEqual(["1", "3"]);
  });

  it("treats punctuation spacing variants as duplicates", () => {
    const alerts = [
      {
        situationId: "a",
        summary: "Southbound SIM1 stop is closed; Buses will detour",
      },
      {
        situationId: "b",
        summary: "Southbound SIM1 stop is closed;Buses will detour",
      },
    ];
    const out = dedupeAlertsBySummary(alerts);
    expect(out.map((x) => x.situationId)).toEqual(["a"]);
  });
});
import { describe, expect, it } from "vitest";
import { dedupeAlertsBySummary } from "../client/lib/alert-display";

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
});
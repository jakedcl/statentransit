import { describe, expect, it } from "vitest";
import { alertPillLabel } from "../client/lib/alert-label";

describe("alertPillLabel", () => {
  const alert = (summary: string) => ({
    situationId: "a1",
    summary,
    description: "",
    affectedLineRefs: ["SIM3C"],
  });

  it("uses alert count when multiple", () => {
    expect(alertPillLabel([alert("One"), alert("Two")])).toBe("2 alerts");
  });

  it("truncates a long single summary to one line", () => {
    const label = alertPillLabel([
      alert(
        "Southbound SIM33C stops above W 23rd St will be closed for construction",
      ),
    ]);
    expect(label.length).toBeLessThanOrEqual(16);
    expect(label.endsWith("…")).toBe(true);
  });

  it("keeps short summaries intact", () => {
    expect(alertPillLabel([alert("Detour")])).toBe("Detour");
  });
});
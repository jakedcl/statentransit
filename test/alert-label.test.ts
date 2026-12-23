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

  it("uses a complete count for a long single summary", () => {
    const label = alertPillLabel([
      alert(
        "Southbound SIM33C stops above W 23rd St will be closed for construction",
      ),
    ]);
    expect(label).toBe("1 alert");
  });

  it("keeps short summaries intact", () => {
    expect(alertPillLabel([alert("Detour")])).toBe("Detour");
  });
});
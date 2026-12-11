import { describe, expect, it } from "vitest";
import { formatScheduledAt } from "../client/lib/format";

// Friday 2026-12-11, 1:23 PM New York.
const now = new Date("2026-12-11T18:23:00.000Z");

describe("formatScheduledAt", () => {
  it("shows just the time for later today", () => {
    expect(formatScheduledAt("2026-12-11T18:50:00.000Z", now)).toBe("1:50 PM");
  });
  it("says Tomorrow for the next New York day, even past midnight UTC", () => {
    expect(formatScheduledAt("2026-12-12T10:21:00.000Z", now)).toBe("Tomorrow 5:21 AM");
    // 11 PM Friday NY is already Saturday in UTC but still today in New York.
    expect(formatScheduledAt("2026-12-12T04:00:00.000Z", now)).toBe("11:00 PM");
  });
  it("names the weekday within the next week (Monday's 4:58 AM is not this morning)", () => {
    expect(formatScheduledAt("2026-12-14T09:58:00.000Z", now)).toBe("Mon 4:58 AM");
  });
  it("uses the date beyond a week", () => {
    expect(formatScheduledAt("2026-12-21T15:00:00.000Z", now)).toBe("Dec 21 10:00 AM");
  });
  it("passes through missing times", () => {
    expect(formatScheduledAt(null, now)).toBe("—");
  });
});

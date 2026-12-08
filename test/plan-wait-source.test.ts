import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";

const origin = "http://localhost";
const env = {} as Parameters<typeof app.request>[2];

describe("trip plan waitSource", () => {
  const stored = new Map<string, Response>();
  beforeEach(() => {
    stored.clear();
    vi.stubGlobal("caches", {
      default: {
        match: vi.fn(async (r: Request) => stored.get(r.url)?.clone()),
        put: vi.fn(async (r: Request, res: Response) => void stored.set(r.url, res.clone())),
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("marks every option live or scheduled, and scheduled options carry no invented numbers", async () => {
    const params = new URLSearchParams({
      startLat: "40.741",
      startLon: "-73.9897",
      endLat: "40.6087",
      endLon: "-74.153",
      at: "2026-12-02T13:00:00Z",
    });
    const res = await app.request(`${origin}/api/trip/plan?${params}`, { headers: { Origin: origin } }, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      asOf: string;
      options: Array<{
        waitSource: string;
        waitMinutes: number | null;
        totalMinutesEstimate: number | null;
        scheduledDepartures?: string[];
      }>;
    };
    // Weekday 8am: the timetable has upcoming service for at least one scheduled option.
    expect(
      body.options.some((o) => o.waitSource === "scheduled" && (o.scheduledDepartures?.length ?? 0) > 0),
    ).toBe(true);
    for (const o of body.options) {
      expect(["live", "scheduled"]).toContain(o.waitSource);
      if (o.waitSource === "scheduled") {
        expect(o.waitMinutes).toBeNull();
        expect(o.totalMinutesEstimate).toBeNull();
        // Timetable departures are extra info only: ISO, ascending, upcoming, at most 3.
        expect(Array.isArray(o.scheduledDepartures)).toBe(true);
        const times = o.scheduledDepartures ?? [];
        expect(times.length).toBeLessThanOrEqual(3);
        expect(times).toEqual([...times].sort());
        for (const iso of times) {
          expect(new Date(iso).getTime()).toBeGreaterThanOrEqual(new Date(body.asOf).getTime());
        }
      } else {
        expect(o.waitMinutes).not.toBeNull();
        expect(o.scheduledDepartures).toBeUndefined();
      }
    }
  });
});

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
      options: Array<{ waitSource: string; waitMinutes: number | null; totalMinutesEstimate: number | null }>;
    };
    for (const o of body.options) {
      expect(["live", "scheduled"]).toContain(o.waitSource);
      if (o.waitSource === "scheduled") {
        expect(o.waitMinutes).toBeNull();
        expect(o.totalMinutesEstimate).toBeNull();
      } else {
        expect(o.waitMinutes).not.toBeNull();
      }
    }
  });
});

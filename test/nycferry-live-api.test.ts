import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";

const origin = "https://statentransit.test";
const env = {} as Parameters<typeof app.request>[2];
const rtDir = join(import.meta.dirname, "fixtures/nycferry/rt");

function stubCaches() {
  const stored = new Map<string, Response>();
  vi.stubGlobal("caches", {
    default: {
      match: async (request: Request) => stored.get(request.url)?.clone(),
      put: async (request: Request, response: Response) => {
        stored.set(request.url, response.clone());
      },
    },
  });
}

describe("GET /api/live/ferry", () => {
  beforeEach(() => stubCaches());
  afterEach(() => vi.unstubAllGlobals());

  it("returns trip ids, stop times, and namespaced stops from the trip-update feed", async () => {
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      if (!url.includes("tripupdate")) throw new Error(`unexpected fetch ${url}`);
      return new Response(readFileSync(join(rtDir, "tripupdate.pb")), {
        headers: { "Content-Type": "application/x-protobuf" },
      });
    });
    const res = await app.request(`${origin}/api/live/ferry`, undefined, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      at: number;
      feedAt: number | null;
      trips: Array<{ id: string; stops: [string, number, 1?][] }> | null;
    };
    expect(body.trips).not.toBeNull();
    expect(body.feedAt).toBeGreaterThan(1_700_000_000_000);
    const trip = body.trips?.find((row) => row.id === "3212");
    expect(trip?.stops.some((stop) => stop[0] === "nycf:23" && stop[1] > 1_000_000_000_000)).toBe(true);
  });

  it("returns trips null when the feed fails", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("upstream down");
    });
    const res = await app.request(`${origin}/api/live/ferry`, undefined, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { trips: unknown };
    expect(body.trips).toBeNull();
  });

  it("rejects a browser origin that is not this app", async () => {
    const res = await app.request(`${origin}/api/live/ferry`, {
      headers: { Origin: "https://evil.example" },
    }, env);
    expect(res.status).toBe(403);
  });
});

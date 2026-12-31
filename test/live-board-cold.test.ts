import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIVE_BOARD_VEHICLES_WAIT_MS } from "../config/network-map";
import app from "../src/index";
import { loadFixture } from "../src/mta/load-fixture";

/** Workers Free: fetches plus Cache API calls in one request. Later calls throw. */
const FREE_PLAN_CALLS = 50;
const STOPS = Array.from({ length: 12 }, (_, i) => String(404200 + i));
const env = { MTA_BUSTIME_API_KEY: "test-key" } as Parameters<typeof app.request>[2];

type Board = { feedStatus: string; vehicles: unknown[]; monitoring: Record<string, unknown> };

describe("12 stops with nothing cached", () => {
  let calls = 0;
  let busFeed: () => Promise<Response>;
  const waiting: Promise<unknown>[] = [];
  const spend = () => {
    calls += 1;
    if (calls > FREE_PLAN_CALLS) throw new Error("Too many subrequests.");
  };
  const get = (path: string) =>
    app.request(`https://statentransit.test${path}`, undefined, env, {
      waitUntil: (work: Promise<unknown>) => void waiting.push(work),
      passThroughOnException: () => undefined,
      props: {},
    } as unknown as ExecutionContext);

  beforeEach(async () => {
    calls = 0;
    waiting.length = 0;
    const stored = new Map<string, Response>();
    vi.stubGlobal("caches", {
      default: {
        match: async (r: Request) => (spend(), stored.get(r.url)?.clone()),
        put: async (r: Request, value: Response) => (spend(), void stored.set(r.url, value)),
      },
    });
    const stop = await loadFixture("stop-monitoring-200535-v2");
    expect(stop).toBeTruthy();
    vi.stubGlobal("fetch", async (url: string) => {
      spend();
      return url.includes("OperatorRef") ? busFeed() : Response.json(stop);
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  // First: a good feed would stay in this process's memory for the tests after it.
  it("sends arrivals without waiting for a slow bus feed", async () => {
    let finish!: (response: Response) => void;
    busFeed = () => new Promise((resolve) => (finish = resolve));
    const started = Date.now();
    const board = (await (await get(`/api/live/board?ids=${STOPS}`)).json()) as Board;
    expect(Date.now() - started).toBeLessThan(LIVE_BOARD_VEHICLES_WAIT_MS + 1_000);
    expect(board.feedStatus).toBe("pending");
    expect(Object.values(board.monitoring)).not.toContain(null);

    // The feed still finishes into the cache, so the next request has the buses.
    finish(Response.json(await loadFixture("vehicle-monitoring-operator-MTA")));
    await Promise.all(waiting);
    calls = 0;
    const next = (await (await get(`/api/live/board?ids=${STOPS}`)).json()) as Board;
    expect(next.feedStatus).toBe("ok");
    expect(next.vehicles.length).toBeGreaterThan(0);
  });

  it("reports both service directions on the map and arrivals endpoints", async () => {
    busFeed = async () => Response.json(await loadFixture("vehicle-monitoring-operator-MTA"));
    for (const path of ["/api/routes/active", "/api/live/board?ids=200535&activeRoutes=1"]) {
      const result = await (await get(path)).json() as {
        routes?: string[]; activeRoutes?: string[]; byDirection: string[][];
      };
      expect(result.byDirection).toHaveLength(2);
      expect([...new Set(result.byDirection.flat())].sort()).toEqual(result.routes ?? result.activeRoutes);
    }
  });

  it.each(["/api/live/board", "/api/stops/monitoring"])(
    "%s loads every stop within the free plan's limit",
    async (path) => {
      vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 3_600_000 });
      try {
        // Worst case: the first operator fails and the second is tried.
        let tries = 0;
        busFeed = async () =>
          ++tries === 1
            ? new Response("busy", { status: 503 })
            : Response.json(await loadFixture("vehicle-monitoring-operator-MTA"));
        const body = (await (await get(`${path}?ids=${STOPS}`)).json()) as Board;
        const monitoring = path.endsWith("board") ? body.monitoring : body;
        expect(Object.keys(monitoring)).toHaveLength(12);
        expect(Object.values(monitoring)).not.toContain(null);
        if (path.endsWith("board")) expect(body.feedStatus).toBe("ok");
        expect(calls).toBeLessThanOrEqual(FREE_PLAN_CALLS);
      } finally {
        vi.useRealTimers();
      }
    },
  );
});

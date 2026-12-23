import { afterEach, expect, it, vi } from "vitest";
import { loadFixture } from "../src/mta/load-fixture";
import * as mta from "../src/mta/client";
import { fetchNetworkVehicles, NETWORK_VEHICLES_BUNDLE_CACHE_URL } from "../src/mta/network-vehicles";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("serves both stale tiers before upstream finishes and never promotes a failed refresh", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const stored = new Map<string, Response>();
  vi.stubGlobal("caches", { default: {
    match: async (r: Request) => stored.get(r.url)?.clone(),
    put: async (r: Request, value: Response) => stored.set(r.url, value),
  } });
  const work: Promise<unknown>[] = [];
  const read = () => fetchNetworkVehicles({}, 30, { waitUntil: (p) => work.push(p) });
  const first = await read();
  const good = await first.text();
  expect(JSON.parse(good).vehicles.length).toBeGreaterThan(0);
  expect((await read()).headers.get("X-Cache")).toBe("HIT-MEM");
  const expireFresh = () => {
    stored.delete(NETWORK_VEHICLES_BUNDLE_CACHE_URL);
    vi.setSystemTime(Date.now() + 31_000);
  };
  expireFresh();

  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  const upstream = vi.spyOn(mta, "fetchMtaJson").mockImplementation(async () => {
    await pending;
    return { data: await loadFixture("vehicle-monitoring-operator-empty"),
      source: "fixture" as const, fetchedAt: new Date().toISOString() };
  });
  const readers = await Promise.all([read(), read()]);
  expect(upstream).toHaveBeenCalledTimes(1);
  for (const stale of readers) {
    expect(stale.headers.get("X-Cache")).toBe("STALE-MEM");
    expect(await stale.text()).toBe(good);
  }
  release();
  await Promise.all(work);
  expect(stored.size).toBe(1);
  expect(await stored.values().next().value!.clone().text()).toBe(good);

  // Model a fresh isolate by expiring memory and retaining the edge copy.
  vi.setSystemTime(Date.now() + 331_000);
  upstream.mockRejectedValue(new Error("offline"));
  const edge = await read();
  expect(edge.headers.get("X-Cache")).toBe("STALE");
  expect(await edge.text()).toBe(good);
  await Promise.all(work);
  expect(stored.size).toBe(1);

  upstream.mockRestore();
  expect((await read()).headers.get("X-Cache")).toBe("STALE");
  await Promise.all(work);
  expect(stored.size).toBe(2);
  const refreshed = await read();
  expect(refreshed.headers.get("X-Cache")).toBe("HIT-MEM");
  expect(await refreshed.text()).not.toBe(good);
});

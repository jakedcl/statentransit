import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PLAN_NET_POINTER_PATH,
  PlanNetError,
  beginPlanNetUse,
  endPlanNetUse,
  loadPlanNet,
  loadedPlanPointer,
  recheckPlanNet,
  resetPlanNetForTests,
} from "../client/lib/plan-net.ts";

const raw = {
  firstDate: "20261229",
  feeds: { bus: { through: "2027-01-02" } },
  stops: {
    "1": { name: "A", lat: 40.544, lon: -74.165, mode: "bus" },
    "2": { name: "B", lat: 40.758, lon: -73.985, mode: "bus" },
  },
  routes: {
    SIM4: { mode: "bus", name: "SIM4", short: "SIM4", color: "#00a", text: "#fff" },
  },
  services: ["1111111"],
  patterns: [
    {
      route: "SIM4",
      dir: "0",
      sign: "Midtown",
      stops: ["1", "2"],
      profiles: [[0, 70]],
      trips: [[0, 400, 0, "sim4-a"]],
    },
  ],
};

function jsonResponse(body: unknown, contentType = "application/json") {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": contentType },
  });
}

function htmlResponse() {
  return new Response("<!doctype html><title>SimBus</title>", {
    status: 200,
    headers: { "Content-Type": "text/html" },
  });
}

afterEach(() => {
  resetPlanNetForTests();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("loadPlanNet", () => {
  it("loads the pointer, then the hashed file, and expands a Net", async () => {
    const fetchMock = vi.fn(async (path: string) => {
      if (path === PLAN_NET_POINTER_PATH) {
        return jsonResponse({
          path: "/data/transit-net-aaa.json",
          hash: "aaa",
          firstDate: raw.firstDate,
          feeds: raw.feeds,
        });
      }
      if (path === "/data/transit-net-aaa.json") return jsonResponse(raw);
      throw new Error(`unexpected ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const net = await loadPlanNet();
    expect(net.stops.get("1")?.region).toBe("si");
    expect(net.stops.get("2")?.region).toBe("manhattan");
    expect(loadedPlanPointer()?.hash).toBe("aaa");
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      PLAN_NET_POINTER_PATH,
      "/data/transit-net-aaa.json",
    ]);
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({ cache: "force-cache" });
  });

  it("retries the pointer once when the hashed file is HTML", async () => {
    let hashedHits = 0;
    const fetchMock = vi.fn(async (path: string) => {
      if (path === PLAN_NET_POINTER_PATH) {
        return jsonResponse({
          path: hashedHits === 0 ? "/data/transit-net-old.json" : "/data/transit-net-new.json",
          hash: hashedHits === 0 ? "old" : "new",
          firstDate: raw.firstDate,
          feeds: raw.feeds,
        });
      }
      if (path === "/data/transit-net-old.json") {
        hashedHits += 1;
        return htmlResponse();
      }
      if (path === "/data/transit-net-new.json") return jsonResponse(raw);
      throw new Error(`unexpected ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const net = await loadPlanNet();
    expect(net.firstDate).toBe(raw.firstDate);
    expect(loadedPlanPointer()?.hash).toBe("new");
  });

  it("reports an error when HTML is still returned after the pointer retry", async () => {
    const fetchMock = vi.fn(async (path: string) => {
      if (path === PLAN_NET_POINTER_PATH) {
        return jsonResponse({
          path: "/data/transit-net-missing.json",
          hash: "missing",
          firstDate: raw.firstDate,
          feeds: raw.feeds,
        });
      }
      return htmlResponse();
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(loadPlanNet()).rejects.toBeInstanceOf(PlanNetError);
    expect(fetchMock.mock.calls.filter((c) => c[0] === PLAN_NET_POINTER_PATH)).toHaveLength(2);
  });

  it("swaps in a changed pointer only between plans", async () => {
    let hash = "aaa";
    const fetchMock = vi.fn(async (path: string) => {
      if (path === PLAN_NET_POINTER_PATH) {
        return jsonResponse({
          path: `/data/transit-net-${hash}.json`,
          hash,
          firstDate: raw.firstDate,
          feeds: raw.feeds,
        });
      }
      return jsonResponse(raw);
    });
    vi.stubGlobal("fetch", fetchMock);

    await loadPlanNet();
    beginPlanNetUse();
    hash = "bbb";
    const swappedWhilePlanning = await recheckPlanNet(Date.now() + 60 * 60 * 1000 + 1);
    expect(swappedWhilePlanning).toBe(false);
    expect(loadedPlanPointer()?.hash).toBe("aaa");
    endPlanNetUse();
    expect(loadedPlanPointer()?.hash).toBe("bbb");
  });
});

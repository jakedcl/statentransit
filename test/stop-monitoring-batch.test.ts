import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";

const origin = "https://statentransit.test";
const env = {} as Parameters<typeof app.request>[2];

describe("batched stop monitoring", () => {
  const stored = new Map<string, Response>();
  const match = vi.fn(async (request: Request) => stored.get(request.url)?.clone());
  const put = vi.fn(async (request: Request, response: Response) => {
    stored.set(request.url, response.clone());
  });

  beforeEach(() => {
    stored.clear();
    match.mockClear();
    put.mockClear();
    vi.stubGlobal("caches", { default: { match, put } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("returns successful stops and null for failures, sharing the single-stop cache", async () => {
    const single = await app.request(origin + "/api/stops/200535/monitoring", undefined, env);
    expect(single.status).toBe(200);
    const oneStop = await single.json();

    const response = await app.request(
      origin + "/api/stops/monitoring?ids=200535,999999,200535",
      undefined,
      env,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ "200535": oneStop, "999999": null });
    expect(put).toHaveBeenCalledTimes(1);

    const second = await app.request(origin + "/api/stops/200535/monitoring", undefined, env);
    expect(second.headers.get("X-Cache")).toBe("HIT");
  });

  it("rejects an oversized or malformed list without reading stop data", async () => {
    for (const ids of ["", "200535,,200536", "not-a-stop", Array(13).fill("200535").join(",")]) {
      const response = await app.request(origin + "/api/stops/monitoring?ids=" + ids, undefined, env);
      expect(response.status).toBe(400);
    }
    expect(match).not.toHaveBeenCalled();
  });
});

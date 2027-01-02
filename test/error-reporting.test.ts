import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scrubEvent, scrubText, shouldReportErrors } from "../config/error-reporting";
import { handleWorkerError } from "../src/error-reporting";
import type { AppEnv } from "../src/routes/api";

describe("scrubText", () => {
  it("drops queries, fragments, emails and coordinates", () => {
    expect(scrubText("GET https://simbus.app/api/stops/nearby?lat=40.58&lon=-74.16 failed")).toBe(
      "GET https://simbus.app/api/stops/nearby failed",
    );
    expect(scrubText("/plan?from=40.5812,-74.1623,Home&to=1")).toBe("/plan");
    expect(scrubText("no stop near 40.58123,-74.16234")).toBe(
      "no stop near [coordinate],[coordinate]",
    );
    expect(scrubText("rejected rider@example.com")).toBe("rejected [email]");
  });

  it("leaves ordinary messages and asset paths alone", () => {
    for (const text of [
      "Cannot read properties of undefined (reading 'lat')",
      "https://simbus.app/assets/index-CYq0DIbw.js",
      "/stop/200535",
    ]) {
      expect(scrubText(text)).toBe(text);
    }
  });
});

it("scrubEvent keeps the failure and drops the rider", () => {
  const event = scrubEvent({
    type: undefined,
    user: { ip_address: "203.0.113.9" },
    extra: { typed: "my house" },
    breadcrumbs: [{ message: "clicked" }],
    exception: { values: [{ type: "Error", value: "bad /plan?to=40.5812,-74.1623,Home" }] },
    request: {
      url: "https://simbus.app/plan?from=me",
      query_string: "from=me",
      cookies: { a: "b" },
      headers: { "User-Agent": "Phone", Referer: "https://simbus.app/plan?from=me" },
    },
  });
  expect(event).toEqual({
    type: undefined,
    user: { geo: {} },
    exception: { values: [{ type: "Error", value: "bad /plan" }] },
    request: { url: "https://simbus.app/plan", headers: { "User-Agent": "Phone" } },
  });
});

it("reports only from the live hosts", () => {
  expect(shouldReportErrors("simbus.app")).toBe(true);
  expect(shouldReportErrors("localhost")).toBe(false);
  expect(shouldReportErrors("statentransit.example.workers.dev")).toBe(false);
});

describe("Worker errors", () => {
  const app = new Hono<AppEnv>();
  app.onError(handleWorkerError);
  app.get("/api/boom/:id", (c) => {
    throw new Error(`boom ${c.req.param("id")} at 40.58123,-74.16234`);
  });

  let sent: Array<{ url: string; body: string }>;
  async function request(url: string) {
    const work: Promise<unknown>[] = [];
    const ctx = {
      waitUntil: (p: Promise<unknown>) => void work.push(p),
      passThroughOnException: () => undefined,
      props: {},
    } as unknown as ExecutionContext;
    const headers = { "CF-Connecting-IP": "203.0.113.9", Cookie: "secret=1" };
    const response = await app.request(url, { headers }, {} as AppEnv["Bindings"], ctx);
    await Promise.all(work);
    return response;
  }

  beforeEach(() => {
    sent = [];
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const body =
        typeof init.body === "string" ? init.body : new TextDecoder().decode(init.body as Uint8Array);
      sent.push({ url, body });
      return new Response("{}");
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("sends one scrubbed report and still answers 500", async () => {
    const url = "https://simbus.app/api/boom/one?lat=40.58123&lon=-74.16234&q=my+house";
    const response = await request(url);
    expect(response.status).toBe(500);
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toContain("ingest.us.sentry.io");
    expect(sent[0].body).toContain("boom one at [coordinate],[coordinate]");
    expect(sent[0].body).toContain('"GET /api/boom/one"');
    expect(sent[0].body).toContain('"infer_ip":"never"');
    for (const secret of ["40.58", "74.16", "my+house", "203.0.113.9", "secret=1"]) {
      expect(sent[0].body).not.toContain(secret);
    }
    await request(url);
    expect(sent, "a repeat within a minute is not sent").toHaveLength(1);
  });

  it("stays quiet off the live site", async () => {
    expect((await request("http://localhost/api/boom/two")).status).toBe(500);
    expect(sent).toHaveLength(0);
  });
});

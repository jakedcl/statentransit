import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../src/routes/api";
import { feedbackHandler } from "../src/routes/feedback-routes";

const SCHEMA = readFileSync(new URL("../migrations/0001_feedback_submits.sql", import.meta.url), "utf8");

/** Enough of D1 over real SQLite to run the handler's actual SQL. */
function fakeD1() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(SCHEMA);
  const db = {
    prepare: (sql: string) => ({
      bind: (...args: Array<string | number>) => ({
        run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } }),
        first: async () => sqlite.prepare(sql).get(...args) ?? null,
      }),
    }),
  };
  return { sqlite, db: db as unknown as D1Database };
}

const app = new Hono<AppEnv>().post("/api/feedback", feedbackHandler);
let d1: ReturnType<typeof fakeD1>;
let send: ReturnType<typeof vi.fn>;

beforeEach(() => {
  d1 = fakeD1();
  send = vi.fn(async () => ({ messageId: "m" }));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

let nextId = 0;
const payload = (over: Record<string, unknown> = {}) => ({
  id: `test-submit-id-${String(nextId++).padStart(4, "0")}`,
  message: "The SIM1C is missing",
  email: "",
  website: "",
  openMs: 20_000,
  ...over,
});

function post(body: unknown, headers: Record<string, string> = {}, env: object = {}) {
  return app.request(
    "https://simbus.app/api/feedback",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://simbus.app",
        "CF-Connecting-IP": "203.0.113.5",
        ...headers,
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    },
    {
      FEEDBACK_DB: d1.db,
      FEEDBACK_EMAIL: { send },
      EMAIL_FROM: "feedback@example.com",
      INQUIRY_TO_EMAIL: "owner@example.com",
      ...env,
    },
  );
}

describe("POST /api/feedback", () => {
  it("emails the message, with replies going to the visitor", async () => {
    const res = await post(payload({ email: "rider@example.com" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0][0]).toMatchObject({
      to: "owner@example.com",
      replyTo: "rider@example.com",
      subject: "SimBus feedback",
    });
    expect(send.mock.calls[0][0].text).toContain("The SIM1C is missing");
  });

  it("sends the same submit only once", async () => {
    const body = payload();
    expect((await post(body)).status).toBe(200);
    expect((await post(body)).status).toBe(200);
    expect(send).toHaveBeenCalledOnce();
  });

  it("does not claim a send that is still in progress", async () => {
    let finish = () => undefined as void;
    send.mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
    const body = payload();
    const first = post(body);
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
    expect((await post(body)).status).toBe(409);
    finish();
    expect((await first).status).toBe(200);
  });

  it("reports a failed send and lets the same submit try again", async () => {
    send.mockRejectedValueOnce(new Error("mail down"));
    const body = payload();
    const res = await post(body);
    expect(res.status).toBe(502);
    expect(((await res.json()) as { error: string }).error).toMatch(/didn’t send/);
    expect((await post(body)).status).toBe(200);
  });

  it("stops one address after 10 an hour, even all at once", async () => {
    const all = await Promise.all(Array.from({ length: 14 }, () => post(payload())));
    expect(all.filter((r) => r.status === 200)).toHaveLength(10);
    expect(all.filter((r) => r.status === 429)).toHaveLength(4);
    expect((await post(payload(), { "CF-Connecting-IP": "203.0.113.6" })).status).toBe(200);
    // A made-up forwarding header doesn't buy more.
    expect((await post(payload(), { "X-Forwarded-For": "198.51.100.1" })).status).toBe(429);
  });

  it("forgets submits after an hour", async () => {
    await post(payload());
    d1.sqlite.exec("UPDATE feedback_submits SET at = at - 3700000");
    await post(payload());
    expect(d1.sqlite.prepare("SELECT COUNT(*) AS n FROM feedback_submits").get()).toEqual({ n: 1 });
  });

  it("flags a too-fast submit but still delivers it", async () => {
    expect((await post(payload({ openMs: 200 }))).status).toBe(200);
    expect(send.mock.calls[0][0].subject).toMatch(/^Check this one/);
  });

  it("never says sent when the hidden field is filled", async () => {
    expect((await post(payload({ website: "http://spam.example" }))).status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ["no message", { message: "  " }],
    ["too long", { message: "x".repeat(2001) }],
    ["bad email", { email: "nope" }],
    ["email with a second header", { email: "a@example.com\r\nBcc: b@example.com" }],
    ["bad id", { id: "x" }],
  ])("rejects %s", async (_name, over) => {
    expect((await post(payload(over))).status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("only takes JSON from this site", async () => {
    expect((await post(payload(), { "Content-Type": "text/plain" })).status).toBe(415);
    expect((await post(payload(), { Origin: "https://evil.example.com" })).status).toBe(403);
    expect((await post(payload(), { Origin: "https://other.workers.dev" })).status).toBe(403);
    expect((await post("not json")).status).toBe(400);
    expect((await post("x".repeat(20_001))).status).toBe(413);
  });

  it.each(["FEEDBACK_DB", "FEEDBACK_EMAIL", "INQUIRY_TO_EMAIL"])(
    "says so when %s isn't set up",
    async (key) => {
      const res = await post(payload(), {}, { [key]: undefined });
      expect(res.status).toBe(503);
      expect(((await res.json()) as { error: string }).error).toMatch(/isn’t connected/);
    },
  );
});

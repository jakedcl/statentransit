import type { Context } from "hono";
import {
  FEEDBACK_MESSAGE_MAX,
  looksLikeEmail,
  type FeedbackPayload,
} from "../../config/feedback";
import { SITE_HOSTS } from "../../config/site-hosts";
import { reportWorkerError } from "../error-reporting";
import type { AppEnv } from "./api";

const BODY_MAX_BYTES = 20_000;
const PER_IP_PER_HOUR = 10;
const HOUR_MS = 3_600_000;
/** A reservation this old with nothing sent means the Worker died mid-send: allow a retry. */
const STALE_SEND_MS = 60_000;
const TOO_FAST_MS = 3_000;

/** Browsers send Origin on every POST: it must be this site, whatever host it is running on. */
function isOwnOrigin(request: Request): boolean {
  const origin = request.headers.get("Origin");
  if (!origin) return true;
  try {
    const { hostname } = new URL(origin);
    return (
      hostname === new URL(request.url).hostname ||
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      SITE_HOSTS.has(hostname)
    );
  } catch {
    return false;
  }
}

function parsePayload(raw: string): FeedbackPayload | null {
  let body: Record<string, unknown> | null;
  try {
    body = JSON.parse(raw) as Record<string, unknown> | null;
  } catch {
    return null;
  }
  if (!body || typeof body !== "object") return null;
  const text = (key: string) => (typeof body[key] === "string" ? body[key].trim() : "");
  const id = text("id");
  if (!/^[\w-]{16,64}$/.test(id)) return null;
  return {
    id,
    message: text("message"),
    email: text("email"),
    website: text("website"),
    openMs: typeof body.openMs === "number" ? body.openMs : 0,
  };
}

type Reservation = "reserved" | "already_sent" | "sending" | "too_many";

/** Claims this submit in one statement, so parallel requests can't slip past the hourly limit. */
async function reserve(db: D1Database, id: string, ip: string, now: number): Promise<Reservation> {
  await db
    .prepare("DELETE FROM feedback_submits WHERE at < ?1 OR (sent = 0 AND at < ?2)")
    .bind(now - HOUR_MS, now - STALE_SEND_MS)
    .run();
  const claimed = await db
    .prepare(
      `INSERT INTO feedback_submits (id, ip, at)
       SELECT ?1, ?2, ?3
       WHERE (SELECT COUNT(*) FROM feedback_submits WHERE ip = ?2) < ?4
       ON CONFLICT (id) DO NOTHING`,
    )
    .bind(id, ip, now, PER_IP_PER_HOUR)
    .run();
  if (claimed.meta.changes > 0) return "reserved";
  const existing = await db
    .prepare("SELECT sent FROM feedback_submits WHERE id = ?1")
    .bind(id)
    .first<{ sent: number }>();
  if (!existing) return "too_many";
  return existing.sent ? "already_sent" : "sending";
}

export async function feedbackHandler(c: Context<AppEnv>) {
  const fail = (status: 400 | 403 | 409 | 413 | 415 | 429 | 502 | 503, error: string) =>
    c.json({ error }, status);

  if (!isOwnOrigin(c.req.raw)) return fail(403, "Send feedback from simbus.app.");
  if (!/^application\/json\b/i.test(c.req.header("Content-Type") ?? "")) {
    return fail(415, "Send feedback from simbus.app.");
  }
  const raw = await c.req.text();
  if (raw.length > BODY_MAX_BYTES) return fail(413, "That message is too long.");

  const payload = parsePayload(raw);
  if (!payload) return fail(400, "That didn’t send. Reload the page and try again.");
  if (payload.website) return fail(400, "That wasn’t delivered.");
  if (!payload.message) return fail(400, "Write a message first.");
  if (payload.message.length > FEEDBACK_MESSAGE_MAX) return fail(400, "That message is too long.");
  if (payload.email && !looksLikeEmail(payload.email)) {
    return fail(400, "Check your email address, or leave it blank.");
  }

  const { FEEDBACK_DB: db, FEEDBACK_EMAIL: mailer, EMAIL_FROM: from, INQUIRY_TO_EMAIL: to } = c.env;
  if (!db || !mailer || !from || !to) {
    return fail(503, "Feedback isn’t connected on this copy of the site.");
  }

  const { id, message, email } = payload;
  // Set by Cloudflare. X-Forwarded-For is whatever the sender says it is.
  const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
  try {
    const claim = await reserve(db, id, ip, Date.now());
    if (claim === "already_sent") return c.json({ ok: true });
    if (claim === "sending") return fail(409, "Still sending. Try again in a minute.");
    if (claim === "too_many") {
      return fail(429, "That’s a lot of messages. Try again in an hour.");
    }
  } catch (err) {
    console.error("feedback: reserve failed", err);
    reportWorkerError(c, err);
    return fail(502, "That didn’t send. Try again in a minute.");
  }

  try {
    await mailer.send({
      from: { email: from, name: "SimBus feedback" },
      to,
      ...(email ? { replyTo: email } : {}),
      // Sent faster than a person types: worth a second look, never dropped.
      subject: payload.openMs < TOO_FAST_MS ? "Check this one: SimBus feedback" : "SimBus feedback",
      text: [
        message,
        "",
        "--",
        email ? `Reply to: ${email}` : "No email left, so you can’t reply to this one.",
        `Browser: ${(c.req.header("User-Agent") ?? "unknown").slice(0, 300)}`,
      ].join("\n"),
    });
  } catch (err) {
    console.error("feedback: send failed", err);
    reportWorkerError(c, err);
    await db
      .prepare("DELETE FROM feedback_submits WHERE id = ?1")
      .bind(id)
      .run()
      .catch((e: unknown) => console.error("feedback: release failed", e));
    return fail(502, "That didn’t send. Try again in a minute.");
  }

  // The email is out. If this fails, the worst case is one repeat email on a retry.
  await db
    .prepare("UPDATE feedback_submits SET sent = 1 WHERE id = ?1")
    .bind(id)
    .run()
    .catch((e: unknown) => console.error("feedback: mark sent failed", e));
  return c.json({ ok: true });
}

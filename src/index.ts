import { Hono } from "hono";
import { api, type AppEnv } from "./routes/api";
import { EMBED_FRAME_ANCESTORS, isSpaDocumentPath } from "./security/embed-framing";

const app = new Hono<AppEnv>();

app.route("/api", api);

app.all("*", async (c) => {
  const response = await c.env.ASSETS.fetch(c.req.raw);
  const url = new URL(c.req.url);
  if (!isSpaDocumentPath(url.pathname)) return response;

  const headers = new Headers(response.headers);
  headers.set("Content-Security-Policy", EMBED_FRAME_ANCESTORS);
  return new Response(response.body, { status: response.status, headers });
});

export default app;
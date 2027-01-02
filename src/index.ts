import { Hono } from "hono";
import { applySecurityHeaders } from "../config/security-headers";
import { handleWorkerError } from "./error-reporting";
import { api, type AppEnv } from "./routes/api";
import { isSpaAppPath, isStaticAssetPath, ROBOTS_TXT } from "./spa-routes";

const app = new Hono<AppEnv>();

app.onError(handleWorkerError);

app.route("/api", api);

async function fetchIndexShell(c: { env: AppEnv["Bindings"]; req: { raw: Request } }) {
  const url = new URL(c.req.raw.url);
  const indexRequest = new Request(new URL("/", url), {
    method: "GET",
    headers: c.req.raw.headers,
  });
  return c.env.ASSETS.fetch(indexRequest);
}

app.all("*", async (c) => {
  const url = new URL(c.req.url);
  const path = url.pathname;

  if (path === "/robots.txt") {
    return new Response(ROBOTS_TXT, {
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  if (isStaticAssetPath(path)) {
    return c.env.ASSETS.fetch(c.req.raw);
  }

  const index = await fetchIndexShell(c);
  const headers = new Headers(index.headers);
  headers.set("Cache-Control", "no-cache");
  if (isSpaAppPath(path)) {
    applySecurityHeaders(headers);
  }
  return new Response(index.body, {
    status: isSpaAppPath(path) ? 200 : 404,
    headers,
  });
});

export default app;

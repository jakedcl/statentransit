import { Hono } from "hono";
import { api, type AppEnv } from "./routes/api";

const app = new Hono<AppEnv>();

app.route("/api", api);

app.get("*", async (c) => {
  const assetRequest = new Request(new URL(c.req.url).pathname, c.req.raw);
  const asset = await c.env.ASSETS.fetch(assetRequest);
  if (asset.status !== 404) return asset;
  const spa = await c.env.ASSETS.fetch(new Request("/index.html"));
  return spa;
});

export default app;
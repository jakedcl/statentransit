import { Hono } from "hono";
import { api, type AppEnv } from "./routes/api";

const app = new Hono<AppEnv>();

app.route("/api", api);

app.all("*", async (c) => {
  return c.env.ASSETS.fetch(c.req.raw);
});

export default app;
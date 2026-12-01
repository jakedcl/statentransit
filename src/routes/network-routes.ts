import { Hono } from "hono";
import { NETWORK_VEHICLES_CACHE_TTL_SECONDS } from "../../config/network-map";
import { networkMapData } from "../gtfs/network-map-data";
import { fetchNetworkVehicles } from "../mta/network-vehicles";
import type { AppEnv } from "./api";

const network = new Hono<AppEnv>();

network.get("/map", (c) =>
  c.json(networkMapData, 200, {
    "Cache-Control": "public, max-age=3600",
  }),
);

network.get("/vehicles", async (c) => {
  const response = await fetchNetworkVehicles(c.env, NETWORK_VEHICLES_CACHE_TTL_SECONDS);
  const headers = new Headers(response.headers);
  const hit = response.headers.get("X-Cache");
  if (hit) headers.set("X-Cache", hit);
  return new Response(response.body, { status: response.status, headers });
});

export { network };
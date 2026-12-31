import { Hono } from "hono";
import { agenciesHandler } from "./agency-routes";
import { alertsHandler } from "./alerts-routes";
import {
  geocodeSearchHandler,
  geocodeStopsHandler,
} from "./geocode-routes";
import { feedbackHandler } from "./feedback-routes";
import { gtfsGeoHandler, healthHandler } from "./misc-routes";
import {
  networkMapHandler,
  networkMapLinesHandler,
  networkVehiclesHandler,
  routeLayoutHandler,
} from "./network-routes";
import { routesNearbyHandler, stopsNearbyHandler } from "./nearby-routes";
import {
  agencyRoutesHandler,
  routeVehiclesHandler,
  routesActiveHandler,
  routesStatusHandler,
} from "./route-routes";
import { liveBoardHandler } from "./live-board-routes";
import { scheduleDeparturesHandler } from "./schedule-routes";
import { ferryLiveHandler } from "./ferry-live-routes";
import { ferryVehiclesHandler } from "./ferry-vehicles-routes";
import {
  stopInfoHandler,
  stopMonitoringHandler,
  stopsMonitoringBatchHandler,
} from "./stop-routes";
import { trip } from "./trip-plan-routes";

export type AppEnv = {
  Bindings: {
    MTA_BUSTIME_API_KEY?: string;
    /** Local/load tests only: redirect MTA, Nominatim, geosearch, alerts HTTP to a mock. */
    UPSTREAM_MOCK_ORIGIN?: string;
    ASSETS: Fetcher;
    /** Feedback form. Absent on previews and local dev, where the form says it isn't connected. */
    FEEDBACK_DB?: D1Database;
    FEEDBACK_EMAIL?: SendEmail;
    EMAIL_FROM?: string;
    INQUIRY_TO_EMAIL?: string;
  };
};

const api = new Hono<AppEnv>();

// The Cache API is ours to manage; browsers must always ask again. Cloudflare's "Browser Cache
// TTL" rewrites max-age=30 to 4 hours on anything read back from cache, and a browser that
// keeps that shows this morning's buses until the afternoon, even after a reload.
api.use("*", async (c, next) => {
  await next();
  if (c.res.headers.has("X-Cache")) c.header("Cache-Control", "no-store");
});

// Registration order matters (Hono matches in order): literal paths such as
// /stops/nearby, /stops/monitoring and /routes/nearby must stay ahead of the
// parameterised /stops/:stopId and /routes/:routeRef/... routes.
api.get("/health", healthHandler);
api.get("/agencies", agenciesHandler);
api.get("/routes/status", routesStatusHandler);
api.get("/routes/active", routesActiveHandler);
api.get("/alerts", alertsHandler);
api.get("/gtfs/geo", gtfsGeoHandler);

api.get("/geocode", geocodeSearchHandler);
api.get("/geocode/stops", geocodeStopsHandler);
api.route("/trip", trip);

api.get("/network/map", networkMapHandler);
api.get("/network/lines", networkMapLinesHandler);
api.get("/routes/:routeRef/layout", routeLayoutHandler);
api.get("/vehicles", networkVehiclesHandler);
api.get("/live/board", liveBoardHandler);
api.get("/live/ferry", ferryLiveHandler);
api.get("/schedule/departures", scheduleDeparturesHandler);
api.get("/ferry/vehicles", ferryVehiclesHandler);

api.get("/stops/nearby", stopsNearbyHandler);
api.get("/routes/nearby", routesNearbyHandler);
api.get("/stops/monitoring", stopsMonitoringBatchHandler);
api.get("/stops/:stopId/monitoring", stopMonitoringHandler);
api.get("/stops/:stopId", stopInfoHandler);
api.get("/routes/:routeRef/vehicles", routeVehiclesHandler);
api.get("/agencies/:agencyId/routes", agencyRoutesHandler);

api.post("/feedback", feedbackHandler);

export { api };

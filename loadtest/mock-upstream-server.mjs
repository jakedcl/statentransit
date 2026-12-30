#!/usr/bin/env node
/**
 * Local stub for MTA Bus Time, geosearch, Nominatim, and bus alerts.
 * Never point production at this — use UPSTREAM_MOCK_ORIGIN only in local wrangler dev.
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(__dirname, "..", "test", "fixtures");

const PORT = Number(process.env.MOCK_UPSTREAM_PORT ?? 8799);
const LATENCY_MS = Number(process.env.MOCK_UPSTREAM_LATENCY_MS ?? 40);

/** Count of upstream requests (for load-test reports). */
export const stats = { requests: 0, byKind: new Map() };

async function readFixture(name) {
  const text = await readFile(join(FIXTURES, name), "utf8");
  return JSON.parse(text);
}

function kindFromPath(pathname) {
  if (pathname.includes("stop-monitoring")) return "mta-stop-monitoring";
  if (pathname.includes("vehicle-monitoring")) return "mta-vehicle-monitoring";
  if (pathname.includes("/api/where/stop")) return "mta-stop-info";
  if (pathname.includes("routes-for-agency")) return "mta-agency-routes";
  if (pathname.includes("bus-alerts") || pathname.includes("mtagtfsfeeds")) {
    return "mta-alerts";
  }
  if (pathname.includes("/v2/autocomplete")) return "geosearch";
  if (pathname.includes("/reverse")) return "nominatim";
  return "other";
}

async function handleRequest(req, res) {
  stats.requests += 1;
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
  const kind = kindFromPath(url.pathname);
  stats.byKind.set(kind, (stats.byKind.get(kind) ?? 0) + 1);

  if (LATENCY_MS > 0) {
    await new Promise((r) => setTimeout(r, LATENCY_MS));
  }

  try {
    let body;
    let contentType = "application/json; charset=utf-8";

    if (kind === "mta-stop-monitoring") {
      const ref = url.searchParams.get("MonitoringRef") ?? "";
      if (ref.includes("203614")) {
        body = await readFixture("stop-monitoring-203614.json");
      } else {
        body = await readFixture("stop-monitoring-200535-v2.json");
      }
    } else if (kind === "mta-vehicle-monitoring") {
      if (url.searchParams.has("OperatorRef")) {
        body = await readFixture("vehicle-monitoring-operator-MTA.json");
      } else {
        body = await readFixture("vehicle-monitoring-SIM3C.json");
      }
    } else if (kind === "mta-stop-info") {
      body = await readFixture("stop-200535.json");
    } else if (kind === "geosearch") {
      body = {
        features: [
          {
            geometry: { coordinates: [-74.077, 40.643] },
            properties: { label: "33 SOUTH STREET, Staten Island, NY" },
          },
        ],
      };
    } else if (kind === "nominatim") {
      body = {
        address: { neighbourhood: "Stapleton", borough: "Staten Island" },
      };
    } else if (kind === "mta-alerts") {
      body = { entity: [] };
    } else {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end(`mock: no handler for ${url.pathname}`);
      return;
    }

    res.writeHead(200, {
      "Content-Type": contentType,
      "X-Mock-Kind": kind,
    });
    res.end(JSON.stringify(body));
  } catch (err) {
    res.writeHead(500, { "Content-Type": "text/plain" });
    res.end(String(err));
  }
}

const server = createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    res.writeHead(500);
    res.end(String(err));
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(
    `mock upstream on http://127.0.0.1:${PORT} (latency ${LATENCY_MS}ms, fixtures ${FIXTURES})`,
  );
});
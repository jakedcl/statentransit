#!/usr/bin/env node
/**
 * Local-only load pass: mock upstream + wrangler dev (miniflare). No Cloudflare edge traffic.
 */
import autocannon from "autocannon";
import { spawn } from "node:child_process";
import { writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const MOCK_PORT = Number(process.env.MOCK_UPSTREAM_PORT ?? 8799);
const WORKER_PORT = Number(process.env.LOAD_WORKER_PORT ?? 8787);
const BASE = `http://127.0.0.1:${WORKER_PORT}`;

const DURATION_S = Number(process.env.LOAD_DURATION_S ?? 8);
const CONNECTIONS = (process.env.LOAD_CONNECTIONS ?? "10,40,80")
  .split(",")
  .map((s) => Number(s.trim()))
  .filter((n) => n > 0);

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForHealth(maxMs = 90_000) {
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await sleep(500);
  }
  throw new Error(`Worker did not become healthy at ${BASE}/api/health`);
}

function spawnLogged(cmd, args, env = process.env) {
  const child = spawn(cmd, args, {
    cwd: ROOT,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", (d) => process.stderr.write(`[${cmd}] ${d}`));
  child.stderr?.on("data", (d) => process.stderr.write(`[${cmd}] ${d}`));
  return child;
}

function runAutocannon({ url, connections, duration }) {
  return new Promise((resolve, reject) => {
    const instance = autocannon(
      {
        url,
        connections,
        duration,
        pipelining: 1,
        headers: {
          Origin: "http://127.0.0.1:5173",
          "CF-Connecting-IP": "203.0.113." + (connections % 200),
        },
      },
      (err, result) => {
        if (err) reject(err);
        else resolve(result);
      },
    );
    autocannon.track(instance, { renderProgressBar: false });
  });
}

function summarize(result) {
  return {
    url: result.url,
    connections: result.connections,
    duration: result.duration,
    requests: result.requests,
    throughput: result.throughput,
    latency: result.latency,
    errors: result.errors,
    timeouts: result.timeouts,
    non2xx: result.non2xx,
  };
}

const SCENARIOS = [
  { name: "health", path: "/api/health" },
  { name: "network_map", path: "/api/network/map" },
  { name: "network_lines", path: "/api/network/lines" },
  { name: "vehicles", path: "/api/vehicles" },
  {
    name: "live_board",
    path: "/api/live/board?ids=200535,203614&travelDirection=all&activeRoutes=1",
  },
  { name: "stops_nearby", path: "/api/stops/nearby?lat=40.643&lon=-74.077" },
  { name: "geocode", path: "/api/geocode?q=st+george" },
  {
    name: "routes_nearby",
    path: "/api/routes/nearby?lat=40.643&lon=-74.077&direction=inbound",
  },
];

async function main() {
  const mock = spawnLogged("node", ["loadtest/mock-upstream-server.mjs"], {
    ...process.env,
    MOCK_UPSTREAM_PORT: String(MOCK_PORT),
  });

  await sleep(300);

  const mockOrigin = `http://127.0.0.1:${MOCK_PORT}`;
  const wrangler = spawnLogged(
    "npx",
    [
      "wrangler",
      "dev",
      "--port",
      String(WORKER_PORT),
      "--ip",
      "127.0.0.1",
      "--var",
      `UPSTREAM_MOCK_ORIGIN:${mockOrigin}`,
      "--var",
      `MTA_BUSTIME_API_KEY:${process.env.MTA_BUSTIME_API_KEY ?? "loadtest-local-key"}`,
    ],
    process.env,
  );

  const cleanup = () => {
    mock.kill("SIGTERM");
    wrangler.kill("SIGTERM");
  };
  process.on("exit", cleanup);
  process.on("SIGINT", () => {
    cleanup();
    process.exit(130);
  });

  try {
    await waitForHealth();
    const report = {
      at: new Date().toISOString(),
      base: BASE,
      mockOrigin,
      durationPerRamp: DURATION_S,
      connectionSteps: CONNECTIONS,
      scenarios: {},
    };

    for (const step of CONNECTIONS) {
      for (const scenario of SCENARIOS) {
        const url = `${BASE}${scenario.path}`;
        const key = `${scenario.name}@${step}c`;
        process.stderr.write(`\nload: ${key} …\n`);
        const raw = await runAutocannon({
          url,
          connections: step,
          duration: DURATION_S,
        });
        report.scenarios[key] = summarize(raw);
      }
    }

    const outDir = join(__dirname, "results");
    await mkdir(outDir, { recursive: true });
    const outPath = join(outDir, "local-latest.json");
    await writeFile(outPath, JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ ok: true, reportPath: outPath }, null, 2));
  } finally {
    cleanup();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
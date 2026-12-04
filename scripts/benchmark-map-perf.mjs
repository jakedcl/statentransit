#!/usr/bin/env node
/**
 * Playwright WebKit + iPhone 13, optional CPU throttle.
 * Reports transfer sizes, JSON parse timing, time-to-lines-visible, legend toggle cost.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { webkit, devices } from "playwright";

const ROOT = join(import.meta.dirname, "..");
const BASE = process.env.BENCH_BASE_URL ?? "http://127.0.0.1:4173";
const CPU = Number(process.env.BENCH_CPU_THROTTLE ?? "4");

function sizeReport() {
  const full = JSON.parse(
    readFileSync(join(ROOT, "src/data/gtfs-network-map.json"), "utf8"),
  );
  const slim = {
    builtAt: full.builtAt,
    routeCount: full.routeCount,
    routes: full.routes,
    stops: full.stops,
  };
  let linesArtifact;
  try {
    linesArtifact = JSON.parse(
      readFileSync(join(ROOT, "src/data/network-map-lines.json"), "utf8"),
    );
  } catch {
    linesArtifact = undefined;
  }
  const row = (name, obj) => {
    const raw = JSON.stringify(obj);
    const gz = gzipSync(raw).length;
    const t0 = performance.now();
    JSON.parse(raw);
    const parseMs = performance.now() - t0;
    return { name, rawKiB: raw.length / 1024, gzipKiB: gz / 1024, parseMs };
  };
  const sizes = [row("gtfs-network-map-full", full), row("network-map-slim", slim)];
  if (linesArtifact) {
    sizes.push(row("network-map-lines", linesArtifact));
    sizes.push(
      row("network-map-lines.lines-only", { lines: linesArtifact.lines }),
    );
  }
  const jsPath = readFileSync(join(ROOT, "package.json"), "utf8");
  void jsPath;
  return sizes;
}

async function runBrowserBench(label, baseUrl, routes, browserType = webkit) {
  const browser = await browserType.launch({ headless: true });
  const context = await browser.newContext({ ...devices["iPhone 13"] });
  const page = await context.newPage();
  if (CPU > 1 && browserType === webkit) {
    // WebKit has no CDP CPU throttle; iPhone 13 profile only.
  } else if (CPU > 1) {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });
  }

  const transfer = { map: 0, lines: 0, js: 0 };
  page.on("response", async (res) => {
    const url = res.url();
    try {
      const body = await res.body();
      const len = body.length;
      if (url.includes("/api/network/map")) transfer.map += len;
      if (url.includes("/api/network/lines")) transfer.lines += len;
      if (url.includes("/assets/index-") && url.endsWith(".js")) transfer.js += len;
    } catch {
      /* aborted */
    }
  });

  for (const [pattern, body] of routes) {
    await page.route(pattern, (r) =>
      r.fulfill(
        typeof body === "string"
          ? { status: 200, contentType: "application/json", body }
          : { status: 200, contentType: "application/json", body: JSON.stringify(body) },
      ),
    );
  }

  const t0 = Date.now();
  await page.goto(`${baseUrl}/map`, { waitUntil: "domcontentloaded", timeout: 120_000 });

  await page.waitForFunction(
    () => {
      const host = document.querySelector(".network-map-host");
      const m = host?.__maplibreMap;
      return Boolean(
        host?.getAttribute("data-map-lines") === "maplibre" &&
          m?.loaded?.() &&
          (m.querySourceFeatures?.("network-lines")?.length ?? 0) > 0,
      );
    },
    { timeout: 120_000 },
  );
  const linesVisibleMs = Date.now() - t0;

  const toggle0 = Date.now();
  await page.evaluate(() => {
    const w = window;
    const toggle = w.__benchToggleRoute;
    if (toggle) toggle("SIM3");
  });
  await page.waitForTimeout(50);
  const toggleMs = Date.now() - toggle0;

  const err = await page.evaluate(() =>
    document.querySelector(".network-map-host")?.getAttribute("data-map-error"),
  );

  await browser.close();
  return { label, linesVisibleMs, toggleMs, transfer, mapError: err, cpu: CPU };
}

async function main() {
  console.log("=== Payload sizes (local files) ===");
  for (const row of sizeReport()) {
    console.log(
      `${row.name}: raw ${row.rawKiB.toFixed(1)} KiB gzip ${row.gzipKiB.toFixed(1)} KiB parse ${row.parseMs.toFixed(1)} ms`,
    );
  }

  const mapJson = readFileSync(join(ROOT, "src/data/gtfs-network-map.json"), "utf8");
  const slim = JSON.stringify({
    ...JSON.parse(mapJson),
    shapes: undefined,
    shapesRaw: undefined,
    multiEdges: undefined,
    multiEdgeDirs: undefined,
  });
  const linesJson = readFileSync(
    join(ROOT, "src/data/network-map-lines.json"),
    "utf8",
  );

  const mockSlim = [
    ["**/api/network/map", slim],
    ["**/api/network/lines", linesJson],
    [
      "**/api/vehicles",
      { vehicles: [], routes: [], asOf: "", fetchedAt: "", source: "fixture" },
    ],
  ];

  console.log(`\n=== WebKit iPhone (${BASE}) CPU note: throttle=${CPU} (CDP N/A on WebKit) ===`);
  try {
    const local = await runBrowserBench("webkit-iphone", BASE, mockSlim, webkit);
    console.log(JSON.stringify(local, null, 2));
    const chrom = await runBrowserBench(
      "chromium-iphone-cpu4x",
      BASE,
      mockSlim,
      (await import("playwright")).chromium,
    );
    console.log(JSON.stringify(chrom, null, 2));
  } catch (e) {
    console.error("local bench failed", e);
  }
}

if (process.argv[1]?.endsWith("benchmark-map-perf.mjs")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

export { sizeReport, runBrowserBench };
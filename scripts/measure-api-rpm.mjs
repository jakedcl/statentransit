/**
 * Count /api/* requests per minute for a page scenario (Playwright).
 * Usage: node scripts/measure-api-rpm.mjs [baseUrl] [scenario]
 * Scenarios: home | route | map-only (home is default; map-only opens / with map waits)
 */
import { chromium } from "playwright";

const baseUrl = process.argv[2] ?? "https://statentransit.dcldev.com";
const scenario = process.argv[3] ?? "home";
const observeMs = Number(process.argv[4] ?? 125_000);

function classify(url) {
  try {
    const u = new URL(url);
    if (!u.pathname.startsWith("/api/")) return null;
    return u.pathname + (u.search ? "?" + u.searchParams.toString().slice(0, 80) : "");
  } catch {
    return null;
  }
}

async function run() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    geolocation: { latitude: 40.6437, longitude: -74.0737 },
    permissions: ["geolocation"],
  });
  const page = await context.newPage();
  const hits = [];

  page.on("request", (req) => {
    const key = classify(req.url());
    if (key) hits.push({ t: Date.now(), path: key.split("?")[0], full: key });
  });

  if (scenario === "route") {
    await page.goto(`${baseUrl}/route/SIM1`, { waitUntil: "networkidle", timeout: 60_000 });
  } else {
    await page.goto(baseUrl, { waitUntil: "networkidle", timeout: 60_000 });
  }

  const start = Date.now();
  await page.waitForTimeout(observeMs);
  const end = Date.now();
  const windowMin = (end - start) / 60_000;

  const byPath = new Map();
  for (const h of hits) {
    byPath.set(h.path, (byPath.get(h.path) ?? 0) + 1);
  }

  const total = hits.length;
  console.log(JSON.stringify({
    baseUrl,
    scenario,
    observeSeconds: Math.round((end - start) / 1000),
    totalApiRequests: total,
    requestsPerMinute: Math.round((total / windowMin) * 10) / 10,
    byPath: Object.fromEntries([...byPath.entries()].sort((a, b) => b[1] - a[1])),
  }, null, 2));

  await browser.close();
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
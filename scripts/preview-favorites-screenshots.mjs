import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const PREVIEW =
  process.env.PREVIEW_URL ??
  "https://lurk-route-favorites-d78f-statentransit.statentransit.workers.dev";
const OUT = "/opt/cursor/artifacts";
const FAVORITES = ["SIM1", "SIM8", "SIM22"];

async function waitForMap(page) {
  const host = page.locator(".network-map-host");
  await host.waitFor({ state: "visible", timeout: 120_000 });
  await host.getAttribute("data-map-init", { timeout: 120_000 });
  await page.waitForTimeout(1500);
}

async function seedFavorites(page) {
  await page.evaluate((routes) => {
    localStorage.setItem("st.favoriteRoutes", JSON.stringify(routes));
    localStorage.setItem("statentransit.showFavoritesOnly", "false");
    localStorage.setItem("statentransit.showInactiveLines", "false");
  }, FAVORITES);
}

async function ensureFavoritesFilterOn(page) {
  const pill = page.getByRole("button", { name: "Favorites", exact: true });
  const pressed = await pill.getAttribute("aria-pressed");
  if (pressed !== "true") await pill.click();
  await pill.waitFor({ state: "visible" });
  await page
    .locator(".network-map-host")
    .waitFor({ state: "attached" });
  await page.waitForFunction(
    () =>
      document
        .querySelector('[aria-label="Favorites"][aria-pressed="true"]') !== null,
    null,
    { timeout: 15_000 },
  );
  await page.waitForTimeout(1200);
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();

  await page.goto(PREVIEW, { waitUntil: "networkidle", timeout: 120_000 });
  await seedFavorites(page);
  await page.reload({ waitUntil: "networkidle" });
  await waitForMap(page);

  await page.locator("#layers-toggle").click();
  await page.locator("#layers-panel").waitFor({ state: "visible" });
  await page.screenshot({
    path: `${OUT}/favorites-grid-starred.png`,
    fullPage: false,
  });

  await page.locator("#layers-toggle").click();
  await page.locator("#layers-panel").waitFor({ state: "visible" });
  await ensureFavoritesFilterOn(page);
  await waitForMap(page);
  await page.screenshot({
    path: `${OUT}/favorites-map-filter-on.png`,
    fullPage: false,
  });

  await page.getByRole("button", { name: "To Manhattan", exact: true }).click();
  await waitForMap(page);
  await page.waitForTimeout(800);
  await page.screenshot({
    path: `${OUT}/favorites-map-with-direction.png`,
    fullPage: false,
  });

  await page.locator("#layers-toggle").click();
  await page.goto(`${PREVIEW}/route/SIM8`, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  await page.screenshot({
    path: `${OUT}/favorites-route-view-star.png`,
    fullPage: false,
  });

  await browser.close();
  console.log("Screenshots saved to", OUT);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
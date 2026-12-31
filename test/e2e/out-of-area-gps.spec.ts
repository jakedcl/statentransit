import { mkdirSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { DOWNTOWN_HUB } from "../../config/downtown-hub.data";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";
import { waitE2eMapPaddingReady } from "./helpers/map-viewport-padding";
import { waitForMapSettled, waitForNetworkMapLines } from "./helpers/network-map-ready";

const ARTIFACT_DIR = "/opt/cursor/artifacts";
const CHICAGO = { latitude: 41.8781, longitude: -87.6298, accuracy: 40 };
const NJ_SUBURBS = { latitude: 40.52, longitude: -74.35, accuracy: 35 };

type MapHost = HTMLElement & { __maplibreMap?: import("maplibre-gl").Map };

async function seedFarGps(context: BrowserContext, fix: typeof CHICAGO) {
  await context.setGeolocation(fix);
  await context.grantPermissions(["geolocation"]);
}

async function openHomeFresh(page: Page) {
  await page.addInitScript(() => {
    localStorage.removeItem("statentransit.userLocation");
  });
  await mockNetworkMapApi(page);
  await page.goto("/");
  await expect(page.locator(".stop-card--arrivals").first()).toBeVisible({ timeout: 25_000 });
}

async function assertOutOfAreaExperience(page: Page, label: string) {
  const note = page.getByTestId("hub-note");
  await expect(note).toBeVisible();
  await expect(note).toContainText("outside the area these buses serve");
  await expect(note).toContainText("Showing Downtown Manhattan");
  await expect(note.getByRole("button", { name: "Pick another spot" })).toBeVisible();
  const panel = page.locator(".arrivals-panel-body");
  const panelBox = await panel.boundingBox();
  const noteBox = await note.boundingBox();
  expect(panelBox).not.toBeNull();
  expect(noteBox).not.toBeNull();
  expect(noteBox!.width).toBeLessThanOrEqual(panelBox!.width + 2);

  await waitForNetworkMapLines(page);
  await waitE2eMapPaddingReady(page);
  await waitForMapSettled(page);

  // The only dot is the downtown spot being shown, never the far-away GPS fix.
  await expect(page.locator(".network-map-host .network-custom-location")).toHaveCount(1);
  await expect(page.locator(".network-map-host .map-marker-user-location")).toHaveCount(0);
  await expect(page.locator(".network-map-host .network-user-location")).toHaveCount(1);

  const camera = await page.evaluate(() => {
    const host = document.querySelector(".network-map-host") as MapHost | null;
    const map = host?.__maplibreMap;
    if (!map) return null;
    const c = map.getCenter();
    return { lat: c.lat, lon: c.lng, zoom: map.getZoom() };
  });
  expect(camera, JSON.stringify(camera)).not.toBeNull();
  expect(camera!.lat).toBeGreaterThan(40.65);
  expect(camera!.lat).toBeLessThan(40.76);
  expect(camera!.lon).toBeGreaterThan(-74.15);
  expect(camera!.lon).toBeLessThan(-73.95);
  expect(camera!.lat).toBeCloseTo(DOWNTOWN_HUB.lat, 0);
  expect(camera!.zoom).toBeGreaterThan(10);

  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("statentransit.userLocation") ?? "null"),
  );
  expect(stored).toMatchObject({
    lat: DOWNTOWN_HUB.lat,
    lon: DOWNTOWN_HUB.lon,
    source: "hub",
  });

  await page.goto("/plan");
  await expect(page.locator("#trip-start")).toHaveValue("");
  await page.reload();
  await expect(page.locator("#trip-start")).toHaveValue("");

  mkdirSync(ARTIFACT_DIR, { recursive: true });
  await page.screenshot({
    path: `${ARTIFACT_DIR}/out-of-area-${label}.png`,
    fullPage: true,
  });
}

test.describe("out-of-area GPS fallback (mobile)", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

  test("Chicago geolocation uses Downtown hub", async ({ page, context }) => {
    await seedFarGps(context, CHICAGO);
    await openHomeFresh(page);
    await assertOutOfAreaExperience(page, "mobile-chicago");
  });

  test("New Jersey suburbs geolocation uses Downtown hub", async ({ page, context }) => {
    await seedFarGps(context, NJ_SUBURBS);
    await openHomeFresh(page);
    await assertOutOfAreaExperience(page, "mobile-nj");
  });
});

test.describe("out-of-area GPS fallback (desktop)", () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false });

  test("Chicago geolocation uses Downtown hub", async ({ page, context }) => {
    await seedFarGps(context, CHICAGO);
    await openHomeFresh(page);
    await assertOutOfAreaExperience(page, "desktop-chicago");
  });

  test("New Jersey suburbs geolocation uses Downtown hub", async ({ page, context }) => {
    await seedFarGps(context, NJ_SUBURBS);
    await openHomeFresh(page);
    await assertOutOfAreaExperience(page, "desktop-nj");
  });
});
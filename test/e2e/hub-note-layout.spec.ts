import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { DOWNTOWN_HUB } from "../../config/downtown-hub.data";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";
import { homeLocationButton } from "./helpers/home-location";

const ARTIFACT_DIR = "/opt/cursor/artifacts";
const CHICAGO = { latitude: 41.8781, longitude: -87.6298, accuracy: 40 };
const CUSTOM_DOWNTOWN = { lat: 40.7132, lon: -74.0089 };

async function expectNoteInsidePanel(page: Page) {
  const panel = page.locator(".arrivals-panel-body");
  const note = page.getByTestId("hub-note");
  await expect(note).toBeVisible();
  const panelBox = await panel.boundingBox();
  const noteBox = await note.boundingBox();
  expect(panelBox).not.toBeNull();
  expect(noteBox).not.toBeNull();
  expect(noteBox!.width).toBeLessThanOrEqual(panelBox!.width + 2);
  expect(noteBox!.x).toBeGreaterThanOrEqual(panelBox!.x - 2);
  expect(noteBox!.x + noteBox!.width).toBeLessThanOrEqual(panelBox!.x + panelBox!.width + 2);
  for (const button of await note.getByRole("button").all()) {
    const btnBox = await button.boundingBox();
    expect(btnBox).not.toBeNull();
    expect(btnBox!.x + btnBox!.width).toBeLessThanOrEqual(panelBox!.x + panelBox!.width + 2);
    expect(btnBox!.x).toBeGreaterThanOrEqual(panelBox!.x - 2);
  }
}

async function openOutOfArea(page: Page) {
  await page.context().setGeolocation(CHICAGO);
  await page.context().grantPermissions(["geolocation"]);
  await page.addInitScript(() => localStorage.removeItem("statentransit.userLocation"));
  await mockNetworkMapApi(page);
  await page.goto("/");
  await expect(page.getByTestId("hub-note")).toContainText("outside the area these buses serve", {
    timeout: 25_000,
  });
}

for (const [label, viewport, isMobile] of [
  ["mobile", { width: 375, height: 812 }, true],
  ["desktop", { width: 1280, height: 800 }, false],
] as const) {
  test.describe(`hub note layout (${label})`, () => {
    test.use({ viewport, isMobile });

    test("out-of-area actions fit the panel", async ({ page }) => {
      await openOutOfArea(page);
      await expectNoteInsidePanel(page);
      mkdirSync(ARTIFACT_DIR, { recursive: true });
      await page.screenshot({
        path: `${ARTIFACT_DIR}/hub-note-${label}-out-of-area.png`,
        fullPage: true,
      });
    });

    test("out-of-area explanation survives reload", async ({ page }) => {
      await openOutOfArea(page);
      await page.reload();
      await expect(page.getByTestId("hub-note")).toContainText("outside the area these buses serve", {
        timeout: 25_000,
      });
      const stored = await page.evaluate(() =>
        JSON.parse(localStorage.getItem("statentransit.userLocation") ?? "null"),
      );
      expect(stored).toMatchObject({
        lat: DOWNTOWN_HUB.lat,
        source: "hub",
        outsideServiceArea: true,
      });
    });

    test("custom location header label fits beside refresh", async ({ page }) => {
      await page.addInitScript((point) => {
        localStorage.setItem(
          "statentransit.userLocation",
          JSON.stringify({
            lat: point.lat,
            lon: point.lon,
            at: new Date().toISOString(),
            source: "custom",
          }),
        );
      }, CUSTOM_DOWNTOWN);
      await mockNetworkMapApi(page);
      await page.goto("/");
      await expect(page.locator(".stop-card--arrivals").first()).toBeVisible({ timeout: 20_000 });
      const head = page.locator(".nearby-stops__head");
      const label = page.getByTestId("nearby-stops-location");
      await expect(label).toBeVisible();
      const title = head.locator(".section-title");
      const refresh = head.getByRole("button", { name: "Refresh arrivals" });
      const [titleBox, labelBox, refreshBox] = await Promise.all([
        title.boundingBox(),
        label.boundingBox(),
        refresh.boundingBox(),
      ]);
      expect(titleBox).not.toBeNull();
      expect(labelBox).not.toBeNull();
      expect(refreshBox).not.toBeNull();
      expect(titleBox!.x + titleBox!.width).toBeLessThanOrEqual(labelBox!.x + 4);
      expect(labelBox!.x + labelBox!.width).toBeLessThanOrEqual(refreshBox!.x + 2);
    });

    test("custom location picker keeps the map visible", async ({ page }) => {
      await page.addInitScript((point) => {
        localStorage.setItem(
          "statentransit.userLocation",
          JSON.stringify({
            lat: point.lat,
            lon: point.lon,
            at: new Date().toISOString(),
            source: "gps",
          }),
        );
      }, CUSTOM_DOWNTOWN);
      await mockNetworkMapApi(page);
      await page.goto("/");
      await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
        timeout: 20_000,
      });
      await homeLocationButton(page).click();
      await page.getByRole("menuitem", { name: "Pick another spot" }).click();
      await expect(page.getByRole("dialog", { name: "Pick another spot" })).toBeVisible();
      if (label === "mobile") {
        await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "peek");
      }
      const mapHost = page.locator(".network-map-host");
      await expect(mapHost).toHaveAttribute("data-map-init", /.+/, { timeout: 20_000 });
      const box = await mapHost.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.height).toBeGreaterThan(label === "mobile" ? 380 : 500);
      await expect
        .poll(async () =>
          page.evaluate(() => {
            const canvas = document.querySelector(
              ".network-map-host .maplibregl-canvas",
            ) as HTMLCanvasElement | null;
            return canvas ? { w: canvas.width, h: canvas.height } : null;
          }),
        )
        .toMatchObject({
          w: expect.any(Number),
          h: expect.any(Number),
        });
      await expect(page.locator(".network-location-pick")).toBeVisible();
    });
  });
}
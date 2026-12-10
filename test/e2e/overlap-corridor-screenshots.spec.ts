import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";
import { waitForMapSettled, waitForNetworkMapLines } from "./helpers/network-map-ready";

const ARTIFACT_DIR = "/opt/cursor/artifacts";

/** W 42nd St near 6th Ave — SIM8, SIM22, SIM25, SIM26, SIM30 share the street. */
const W42ND_SHARED = { lat: 40.75567, lon: -73.98608 };
/** Broadway / E 13 St — many SIM routes overlap. */
const BROADWAY_E13 = { lat: 40.7338, lon: -73.9911 };
/** Richmond Av on Staten Island (express corridor overlaps). */
const RICHMOND_AV = { lat: 40.59596, lon: -74.08583 };

const CORRIDORS = [
  { slug: "w42nd-shared", ...W42ND_SHARED },
  { slug: "broadway-e13", ...BROADWAY_E13 },
  { slug: "richmond-av", ...RICHMOND_AV },
] as const;

type Viewport = { tag: string; width: number; height: number };

function mapPadding(viewport: Viewport) {
  return viewport.tag === "mobile"
    ? { top: 72, bottom: 100, left: 8, right: 8 }
    : { top: 48, bottom: 48, left: 400, right: 48 };
}

async function setupMap(page: Page, pillOn: boolean) {
  await mockNetworkMapApi(page);
  await page.route("**/api/health", (r) => r.fulfill({ json: { fixtureMode: false } }));
  await page.route("**/api/vehicles", (r) =>
    r.fulfill({
      json: {
        asOf: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        source: "fixture",
        routes: [],
        vehicles: [],
      },
    }),
  );
  await page.route("**/api/routes/active*", (r) =>
    r.fulfill({ json: { asOf: new Date().toISOString(), windowMinutes: 60, routes: [] } }),
  );

  await page.goto("/map");
  await waitForNetworkMapLines(page);

  if (page.viewportSize()?.width === 390) {
    const sheet = page.locator(".sheet");
    const handle = page.locator(".sheet__handle");
    for (let i = 0; i < 3; i++) {
      const snap = await sheet.getAttribute("data-snap");
      if (snap === "peek") break;
      await handle.click();
    }
  }

  await page.getByRole("button", { name: "Map layers" }).click();
  const panel = page.getByRole("group", { name: "Map layers" });
  const pill = panel.getByRole("button", { name: "Inactive lines", exact: true });
  const pressed = await pill.getAttribute("aria-pressed");
  if (pillOn && pressed !== "true") await pill.click();
  if (!pillOn && pressed === "true") await pill.click();
  await expect(pill).toHaveAttribute("aria-pressed", pillOn ? "true" : "false");
  await page.getByRole("button", { name: "Close layers" }).click();
  await expect(panel).toHaveCount(0);
}

async function shot(
  page: Page,
  corridor: (typeof CORRIDORS)[number],
  zoom: number,
  tag: string,
  viewport: Viewport,
  pillTag: string,
) {
  const padding = mapPadding(viewport);
  await page.evaluate(
    ({ lon, lat, zoom: z, padding }) => {
      const host = document.querySelector(".network-map-host") as HTMLElement & {
        __maplibreMap?: import("maplibre-gl").Map;
      };
      host?.__maplibreMap?.jumpTo({ center: [lon, lat], zoom: z, duration: 0, padding });
    },
    { lon: corridor.lon, lat: corridor.lat, zoom, padding },
  );
  await waitForMapSettled(page);
  await page.waitForTimeout(300);
  await page.screenshot({
    path: `${ARTIFACT_DIR}/overlap-${corridor.slug}-${viewport.tag}-${pillTag}-z${tag}.png`,
    fullPage: false,
  });
}

test.describe("overlap corridor proof screenshots", () => {
  for (const viewport of [
    { tag: "mobile", width: 390, height: 844 },
    { tag: "desktop", width: 1280, height: 800 },
  ] as const) {
    for (const pillOn of [false, true] as const) {
      const pillTag = pillOn ? "inactive-on" : "grey-off";
      test(`${viewport.tag} inactive pill ${pillOn ? "on" : "off"}`, async ({ page }) => {
        mkdirSync(ARTIFACT_DIR, { recursive: true });
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await setupMap(page, pillOn);
        for (const corridor of CORRIDORS) {
          await shot(page, corridor, 14, "14", viewport, pillTag);
          await shot(page, corridor, 19, "19", viewport, pillTag);
        }
      });
    }
  }
});
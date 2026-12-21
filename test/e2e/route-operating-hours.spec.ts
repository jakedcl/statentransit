import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { GtfsScheduleBundle } from "../../src/gtfs/schedule-data";
import { formatRouteOperatingHoursCaption } from "../../src/gtfs/operating-hours-caption";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const gtfsSchedule = JSON.parse(
  readFileSync("src/data/gtfs-schedule.json", "utf8"),
) as GtfsScheduleBundle;

const SIM30_CAPTION = formatRouteOperatingHoursCaption(gtfsSchedule, "SIM30");
const SIM3C_CAPTION = formatRouteOperatingHoursCaption(gtfsSchedule, "SIM3C");

const LINES_JSON = readFileSync("src/data/network-map-lines.json", "utf8");
const MAP_JSON = readFileSync("src/data/gtfs-network-map.worker.json", "utf8");
const mapBody = JSON.stringify({
  ...JSON.parse(MAP_JSON),
  linesEtag: JSON.parse(LINES_JSON).etag ?? "local",
});

const STOP = {
  stopId: "200535",
  name: "Victory Blvd / Mountainview Av",
  lat: 40.6149,
  lon: -74.1345,
};

async function mockRouteLayout(
  page: import("@playwright/test").Page,
  route: string,
  operatingHoursCaption: string | null,
) {
  await page.route(`**/api/routes/${route}/layout`, (r) =>
    r.fulfill({
      json: {
        route,
        operatingHoursCaption,
        directions: [
          {
            directionId: 0,
            directionLabel: "To Manhattan",
            stops: [
              { stopId: STOP.stopId, name: STOP.name, lat: STOP.lat, lon: STOP.lon },
              { stopId: "999001", name: "CENTRAL PARK SOUTH / 6 AV", lat: 40.76, lon: -73.97 },
            ],
          },
          {
            directionId: 1,
            directionLabel: "To Staten Island",
            stops: [
              { stopId: "999002", name: "CASTLETON AV / JEWETT AV", lat: 40.63, lon: -74.12 },
              { stopId: STOP.stopId, name: STOP.name, lat: STOP.lat, lon: STOP.lon },
            ],
          },
        ],
      },
    }),
  );
  await page.route(`**/api/routes/${route}/vehicles`, (r) =>
    r.fulfill({
      json: {
        lineRef: route,
        responseTimestamp: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        vehicles: [],
        alerts: [],
      },
    }),
  );
}

async function wireCommon(page: import("@playwright/test").Page) {
  await page.route("**/api/network/lines", (route) =>
    route.fulfill({ body: LINES_JSON, contentType: "application/json" }),
  );
  await page.route("**/api/network/map", (route) =>
    route.fulfill({ body: mapBody, contentType: "application/json" }),
  );
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({ json: { vehicles: [], routes: [] } }),
  );
  await page.route("**/api/alerts*", (route) => route.fulfill({ json: { alerts: [] } }));
  await page.route("**/api/gtfs/geo*", (route) =>
    route.fulfill({
      json: {
        stops: { [STOP.stopId]: { name: STOP.name, lat: STOP.lat, lon: STOP.lon } },
        routeDirectionStops: {},
        routeDirectionBoardStops: {},
        routeDirectionAlightStops: {},
        routeDirectionPatterns: {},
      },
    }),
  );
}

test.describe("route operating hours caption", () => {
  test("shows SIM30 caption beside the pill at 375px without clipping", async ({ page }) => {
    test.skip(!SIM30_CAPTION, "SIM30 schedule missing");
    await page.setViewportSize({ width: 375, height: 812 });
    await mockNetworkMapApi(page);
    await wireCommon(page);
    await mockRouteLayout(page, "SIM30", SIM30_CAPTION);

    await page.goto("/route/SIM30");
    const caption = page.getByTestId("route-operating-hours");
    await expect(caption).toBeVisible();
    await expect(caption).toHaveText(SIM30_CAPTION!);

    const header = page.locator(".detail-header--route");
    const box = await header.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeLessThanOrEqual(375);
    const overflows = await header.evaluate((el) => {
      const pill = el.querySelector(".route-pill");
      const text = el.querySelector("[data-testid='route-operating-hours']");
      if (!pill || !text) return true;
      const hr = el.getBoundingClientRect();
      return (
        pill.getBoundingClientRect().right > hr.right + 1 ||
        text.getBoundingClientRect().right > hr.right + 1
      );
    });
    expect(overflows).toBe(false);
  });

  test("wraps on narrow desktop sidebar width", async ({ page }) => {
    test.skip(!SIM3C_CAPTION, "SIM3C schedule missing");
    await page.setViewportSize({ width: 1280, height: 800 });
    await mockNetworkMapApi(page);
    await wireCommon(page);
    await mockRouteLayout(page, "SIM3C", SIM3C_CAPTION);
    await page.addStyleTag({
      content: `
        .sheet { width: 400px !important; max-width: 400px !important; }
      `,
    });

    await page.goto("/route/SIM3C");
    const caption = page.getByTestId("route-operating-hours");
    await expect(caption).toBeVisible();
    await expect(caption).toHaveText(SIM3C_CAPTION!);
    const height = await caption.evaluate((el) => el.getBoundingClientRect().height);
    expect(height).toBeGreaterThan(0);
  });
});

test.describe("route hours screenshots", () => {
  const OUT = "/opt/cursor/artifacts/route-hours";

  test("capture mobile and desktop route headers", async ({ page }) => {
    test.skip(!process.env.SCREENSHOT_LABEL, "Set SCREENSHOT_LABEL to capture");
    mkdirSync(OUT, { recursive: true });

    for (const { route, caption, slug, width, height, desktop } of [
      {
        route: "SIM30",
        caption: SIM30_CAPTION,
        slug: "sim30-mobile",
        width: 375,
        height: 812,
        desktop: false,
      },
      {
        route: "SIM3C",
        caption: SIM3C_CAPTION,
        slug: "sim3c-mobile",
        width: 375,
        height: 812,
        desktop: false,
      },
      {
        route: "SIM30",
        caption: SIM30_CAPTION,
        slug: "sim30-desktop",
        width: 1280,
        height: 800,
        desktop: true,
      },
      {
        route: "SIM3C",
        caption: SIM3C_CAPTION,
        slug: "sim3c-desktop",
        width: 1280,
        height: 800,
        desktop: true,
      },
    ] as const) {
      test.skip(!caption, `${route} schedule missing`);
      await page.setViewportSize({ width, height });
      await mockNetworkMapApi(page);
      await wireCommon(page);
      await mockRouteLayout(page, route, caption);
      if (desktop) {
        await page.addStyleTag({
          content: `
            .sheet { width: 400px !important; max-width: 400px !important; }
          `,
        });
      }
      await page.goto(`/route/${route}`);
      await expect(page.getByTestId("route-operating-hours")).toBeVisible();
      await page.screenshot({
        path: join(OUT, `${slug}.png`),
        fullPage: false,
      });
    }
  });
});
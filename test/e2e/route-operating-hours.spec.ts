import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { GtfsScheduleBundle } from "../../src/gtfs/schedule-data";
import {
  formatRouteOperatingHoursCaption,
  routeOperatingHoursSegments,
} from "../../src/gtfs/operating-hours-caption";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const gtfsSchedule = JSON.parse(
  readFileSync("src/data/gtfs-schedule.json", "utf8"),
) as GtfsScheduleBundle;

const SIM30_CAPTION = formatRouteOperatingHoursCaption(gtfsSchedule, "SIM30");
const SIM4C_CAPTION = formatRouteOperatingHoursCaption(gtfsSchedule, "SIM4C");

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

function layoutPayload(route: string) {
  const operatingHoursSegments = routeOperatingHoursSegments(gtfsSchedule, route);
  const operatingHoursCaption = formatRouteOperatingHoursCaption(gtfsSchedule, route);
  return { operatingHoursCaption, operatingHoursSegments };
}

async function mockRouteLayout(page: import("@playwright/test").Page, route: string) {
  const hours = layoutPayload(route);
  await page.route(`**/api/routes/${route}/layout`, (r) =>
    r.fulfill({
      json: {
        route,
        ...hours,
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
    await mockRouteLayout(page, "SIM30");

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

  test("wraps on narrow desktop sidebar width without orphan day labels", async ({
    page,
  }) => {
    test.skip(!SIM4C_CAPTION, "SIM4C schedule missing");
    await page.setViewportSize({ width: 1280, height: 800 });
    await mockNetworkMapApi(page);
    await wireCommon(page);
    await mockRouteLayout(page, "SIM4C");
    await page.addStyleTag({
      content: `
        .sheet { width: 400px !important; max-width: 400px !important; }
      `,
    });

    await page.goto("/route/SIM4C");
    const caption = page.getByTestId("route-operating-hours");
    await expect(caption).toBeVisible();
  await expect(caption).toHaveText(SIM4C_CAPTION!);
    const orphanedSun = await caption.evaluate((el) => {
      const segments = el.querySelectorAll(".route-hours-caption__segment");
      for (const seg of segments) {
        const day = seg.querySelector(".route-hours-caption__day");
        const times = seg.querySelector(".route-hours-caption__times");
        if (!day || !times) return true;
        const dayBottom = day.getBoundingClientRect().bottom;
        const timesTop = times.getBoundingClientRect().top;
        if (timesTop > dayBottom + 2) return true;
      }
      const ranges = el.querySelectorAll(".route-hours-caption__range");
      for (const range of ranges) {
        const text = range.textContent ?? "";
        if (text.endsWith("–") || text.startsWith("–")) return true;
      }
      return false;
    });
    expect(orphanedSun).toBe(false);
  });
});

test.describe("route hours screenshots", () => {
  const OUT = "/opt/cursor/artifacts/route-hours";

  test("capture mobile and desktop route headers", async ({ page }) => {
    test.skip(!process.env.SCREENSHOT_LABEL, "Set SCREENSHOT_LABEL to capture");
    mkdirSync(OUT, { recursive: true });

    for (const { route, slug, width, height, desktop } of [
      { route: "SIM30", slug: "sim30-mobile", width: 375, height: 812, desktop: false },
      { route: "SIM1", slug: "sim1-mobile", width: 375, height: 812, desktop: false },
      { route: "SIM1C", slug: "sim1c-mobile", width: 375, height: 812, desktop: false },
      { route: "SIM4C", slug: "sim4c-mobile", width: 375, height: 812, desktop: false },
      { route: "SIM30", slug: "sim30-desktop", width: 1280, height: 800, desktop: true },
      { route: "SIM1", slug: "sim1-desktop", width: 1280, height: 800, desktop: true },
      { route: "SIM1C", slug: "sim1c-desktop", width: 1280, height: 800, desktop: true },
      { route: "SIM4C", slug: "sim4c-desktop", width: 1280, height: 800, desktop: true },
    ] as const) {
      await page.setViewportSize({ width, height });
      await mockNetworkMapApi(page);
      await wireCommon(page);
      await mockRouteLayout(page, route);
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
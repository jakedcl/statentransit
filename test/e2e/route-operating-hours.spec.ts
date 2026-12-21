import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { GtfsScheduleBundle } from "../../src/gtfs/schedule-data";
import {
  formatRouteOperatingHoursCaption,
  routeOperatingHoursSegments,
} from "../../src/gtfs/operating-hours-caption";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const gtfsSchedule = JSON.parse(
  readFileSync("src/data/gtfs-schedule.json", "utf8"),
) as GtfsScheduleBundle;

const LAYOUT_ROUTES = ["SIM30", "SIM3C", "SIM33C", "SIM4C"] as const;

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

async function mockRouteLayout(page: Page, route: string) {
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

async function wireCommon(page: Page) {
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

async function openRoute(
  page: Page,
  route: string,
  viewport: { width: number; height: number },
  desktop: boolean,
) {
  await page.setViewportSize(viewport);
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
}

async function assertCaptionLayout(page: Page) {
  const layoutOk = await page.evaluate(() => {
    const caption = document.querySelector("[data-testid='route-operating-hours']");
    const star = document.querySelector(".favorite-route-btn");
    const header = document.querySelector(".detail-header--route");
    if (!caption || !star || !header) return { ok: false, reason: "missing-nodes" };

    const cr = caption.getBoundingClientRect();
    const sr = star.getBoundingClientRect();
    const hr = header.getBoundingClientRect();
    if (cr.right > sr.left + 1) return { ok: false, reason: "overlaps-star" };
    if (cr.right > hr.right + 1) return { ok: false, reason: "past-header" };
    if (cr.left < hr.left - 1) return { ok: false, reason: "before-header" };

    const orphans = caption.querySelectorAll(".route-hours-caption__chunk");
    for (const chunk of orphans) {
      const range = chunk.querySelector(".route-hours-caption__range");
      const day = chunk.querySelector(".route-hours-caption__day");
      if (range) {
        const text = range.textContent ?? "";
        if (text.endsWith("–") || text.startsWith("–")) {
          return { ok: false, reason: "split-range" };
        }
      }
      if (day && range) {
        const db = day.getBoundingClientRect().bottom;
        const rt = range.getBoundingClientRect().top;
        if (rt > db + 4) return { ok: false, reason: "orphan-day" };
      }
    }

    type LineEl = Element;
    const flowEls = [
      ...caption.querySelectorAll(".route-hours-caption__chunk"),
      ...caption.querySelectorAll(".route-hours-caption__sep-trail"),
    ];
    if (!flowEls.length) return { ok: true };

    const tops = flowEls.map((el) => Math.round(el.getBoundingClientRect().top));
    const minTop = Math.min(...tops);
    const lines = new Map<number, LineEl[]>();
    for (const el of flowEls) {
      const lineKey = Math.round(el.getBoundingClientRect().top);
      const list = lines.get(lineKey) ?? [];
      list.push(el);
      lines.set(lineKey, list);
    }
    for (const [, els] of lines) {
      const first = els[0];
      if (first.classList.contains("route-hours-caption__sep-trail")) {
        return { ok: false, reason: "leading-sep" };
      }
      const text = first.textContent?.trim() ?? "";
      if (text.startsWith("·")) return { ok: false, reason: "leading-dot" };
    }
    void minTop;
    return { ok: true };
  });
  expect(layoutOk.ok, layoutOk.reason ?? "layout").toBe(true);
}

for (const route of LAYOUT_ROUTES) {
  test.describe(`route hours layout ${route}`, () => {
    test(`mobile 375×812 ${route}`, async ({ page }) => {
      await openRoute(page, route, { width: 375, height: 812 }, false);
      await assertCaptionLayout(page);
      const caption = formatRouteOperatingHoursCaption(gtfsSchedule, route);
      if (caption) {
        await expect(page.getByTestId("route-operating-hours")).toHaveText(caption);
      }
    });

    test(`desktop 1280×800 ${route}`, async ({ page }) => {
      await openRoute(page, route, { width: 1280, height: 800 }, true);
      await assertCaptionLayout(page);
    });
  });
}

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
      await openRoute(page, route, { width, height }, desktop);
      await page.screenshot({
        path: join(OUT, `${slug}.png`),
        fullPage: false,
      });
    }
  });
});
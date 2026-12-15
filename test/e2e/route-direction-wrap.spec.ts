import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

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

test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

async function wireRoutePage(page: import("@playwright/test").Page) {
  await page.route("**/api/network/lines", (route) =>
    route.fulfill({ body: LINES_JSON, contentType: "application/json" }),
  );
  await page.route("**/api/network/map", (route) =>
    route.fulfill({ body: mapBody, contentType: "application/json" }),
  );
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({ json: { vehicles: [], routes: [] } }),
  );
  await page.route("**/api/gtfs/geo*", (route) =>
    route.fulfill({
      json: {
        stops: { [STOP.stopId]: { name: STOP.name, lat: STOP.lat, lon: STOP.lon } },
        routeDirectionStops: { SIM3C: { "0": [STOP.stopId], "1": [STOP.stopId] } },
        routeDirectionBoardStops: { SIM3C: { "0": [STOP.stopId], "1": [STOP.stopId] } },
        routeDirectionAlightStops: { SIM3C: { "0": [STOP.stopId], "1": [STOP.stopId] } },
        routeDirectionPatterns: {},
      },
    }),
  );
  await page.route("**/api/routes/SIM3C/layout", (route) =>
    route.fulfill({
      json: {
        route: "SIM3C",
        directions: [
          {
            directionId: 0,
            directionLabel: "To Manhattan",
            stops: [
              { stopId: STOP.stopId, name: STOP.name },
              { stopId: "999001", name: "CENTRAL PARK SOUTH / 6 AV" },
            ],
          },
          {
            directionId: 1,
            directionLabel: "To Staten Island",
            stops: [
              { stopId: "999002", name: "CASTLETON AV / JEWETT AV" },
              { stopId: STOP.stopId, name: STOP.name },
            ],
          },
        ],
      },
    }),
  );
  await page.route("**/api/routes/SIM3C/vehicles", (route) =>
    route.fulfill({
      json: {
        lineRef: "SIM3C",
        responseTimestamp: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        vehicles: [],
        alerts: [],
      },
    }),
  );
  await page.route("**/api/alerts*", (route) => route.fulfill({ json: { alerts: [] } }));
}

test("SIM3C direction terminal does not orphan a street suffix at 375px", async ({
  page,
}) => {
  await wireRoutePage(page);
  await page.goto("/route/SIM3C");
  const terminal = page.locator(".route-direction__btn").first().locator(".route-direction__terminal");
  await expect(terminal).toBeVisible();

  const metrics = await terminal.evaluate((el) => {
    const text = el.textContent ?? "";
    const avIndex = text.indexOf("Av");
    if (avIndex < 0) return { ok: false, reason: "missing Av" };
    const range = document.createRange();
    range.setStart(el.firstChild!, avIndex);
    range.setEnd(el.firstChild!, avIndex + 2);
    const avTop = range.getBoundingClientRect().top;
    const digitMatch = text.match(/(\d)\s*(?:\u00a0)?Av/);
    if (!digitMatch || digitMatch.index == null) return { ok: false, reason: "missing digit" };
    const digitIndex = digitMatch.index + digitMatch[0].indexOf(digitMatch[1]!);
    range.setStart(el.firstChild!, digitIndex);
    range.setEnd(el.firstChild!, digitIndex + 1);
    const digitTop = range.getBoundingClientRect().top;
    return { ok: Math.abs(avTop - digitTop) < 1, avTop, digitTop };
  });

  expect(metrics.ok, JSON.stringify(metrics)).toBe(true);
});
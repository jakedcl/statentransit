import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { DOWNTOWN_HUB } from "../../config/downtown-hub.data";
import { semanticDirectionForRouteGtfs } from "../../config/route-travel-semantic";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const SI_HOME = { lat: 40.6149, lon: -74.1345 };

const schedule = JSON.parse(readFileSync("src/data/gtfs-schedule.json", "utf8"));

/** A Staten Island-bound route (and its GTFS direction) that boards at this stop. */
function siBoundRouteAt(stopId: string): { route: string; directionId: 0 | 1 } {
  for (const [route, dirs] of Object.entries(
    schedule.routeDirectionBoardStops as Record<string, Record<string, string[]>>,
  )) {
    for (const [dir, ids] of Object.entries(dirs)) {
      const directionId = dir === "1" ? 1 : 0;
      if (ids.includes(stopId) && semanticDirectionForRouteGtfs(schedule, route, directionId) === 1) {
        return { route, directionId };
      }
    }
  }
  return { route: "SIM1", directionId: 1 };
}

/** Deterministic minutes per stop, unrelated to distance, so soonest-first is visible. */
function minutesFor(stopId: string): number {
  let h = 0;
  for (const c of stopId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return 2 + (h % 40);
}

async function mockMonitoring(page: Page) {
  await mockNetworkMapApi(page);
  await page.route("**/api/health", (route) =>
    route.fulfill({ json: { ok: true, fixtureMode: false, scheduleReliable: true } }),
  );
  const requested: string[][] = [];
    await page.route("**/api/live/board?*", (route) =>
    route.fulfill({
      json: {
        asOf: new Date().toISOString(),
        vehicles: [],
        vehiclesFetchedAt: new Date().toISOString(),
        feedStatus: "ok",
        monitoring: {},
        activeRoutes: [],
      },
    }),
  );

await page.route("**/api/stops/monitoring?*", (route) => {
    const ids = new URL(route.request().url()).searchParams.get("ids")?.split(",") ?? [];
    requested.push(ids);
    const now = Date.now();
    return route.fulfill({
      json: Object.fromEntries(
        ids.map((id) => {
          const mins = minutesFor(id);
          const { route: routeShortName, directionId } = siBoundRouteAt(id);
          const iso = new Date(now + mins * 60_000).toISOString();
          return [
            id,
            {
              stopCode: id,
              fetchedAt: new Date(now).toISOString(),
              responseTimestamp: new Date(now).toISOString(),
              alerts: [],
              arrivals: [
                {
                  lineRef: `MTA NYCT_${routeShortName}`,
                  routeShortName,
                  directionId,
                  destinationName: "Staten Island",
                  expectedArrivalTime: iso,
                  aimedArrivalTime: iso,
                  minutesAway: mins,
                  trackingState: "live",
                  vehicleRef: `bus-${id}`,
                  tripId: `trip-${id}`,
                },
              ],
            },
          ];
        }),
      ),
    });
  });
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({ json: { asOf: new Date().toISOString(), vehicles: [], routes: [] } }),
  );
  return requested;
}

test.describe("Downtown hub preset", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

  test("one tap sets the hub, Nearby is Staten Island-bound and soonest first, GPS is one tap back", async ({
    page,
  }) => {
    await page.addInitScript((home) => {
      if (sessionStorage.getItem("hub-spec-seeded")) return;
      sessionStorage.setItem("hub-spec-seeded", "1");
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({ ...home, at: new Date().toISOString(), source: "gps" }),
      );
      localStorage.setItem("statentransit.travelDirectionFilter", "to_manhattan");
    }, SI_HOME);
    // A device fix on Staten Island, for "Use my location".
    await page.addInitScript((home) => {
      const position = {
        coords: {
          latitude: home.lat,
          longitude: home.lon,
          accuracy: 20,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
        },
        timestamp: Date.now(),
      } as GeolocationPosition;
      navigator.geolocation.getCurrentPosition = (ok) => setTimeout(() => ok(position), 50);
      navigator.geolocation.watchPosition = (ok) => {
        setTimeout(() => ok(position), 50);
        return 1;
      };
    }, SI_HOME);
    const requested = await mockMonitoring(page);

    await page.goto("/");
    await expect(page.locator(".stop-card--arrivals").first()).toBeVisible({ timeout: 20_000 });

    await page
      .locator(".where-to-row__tools")
      .getByRole("button", { name: "Location options" })
      .click();
    const hubItem = page.getByRole("menuitem", { name: /Downtown Manhattan/ });
    await expect(hubItem).toContainText(`${DOWNTOWN_HUB.routes.length} lines to Staten Island`);
    const monitoringAfterHub = page.waitForResponse(
      (r) => r.url().includes("/api/stops/monitoring") && r.ok(),
    );
    await hubItem.click();
    await monitoringAfterHub;

    await expect(page.locator(".where-to-location-mode")).toHaveCount(0);
    const note = page.getByTestId("hub-note");
    await expect(note).toContainText("Downtown Manhattan");
    await expect(note).toContainText("Broadway / Barclay St");
    await expect(note).toContainText("To Staten Island · soonest first");
    const stored = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("statentransit.userLocation") ?? "null"),
    );
    expect(stored).toMatchObject({ lat: DOWNTOWN_HUB.lat, lon: DOWNTOWN_HUB.lon, source: "hub" });

    // Every card is Staten Island-bound, even with "To Manhattan" picked in Layers.
    const cards = page.locator(".stop-card--arrivals");
    await expect(cards.first()).toBeVisible();
    await expect.poll(() => cards.count()).toBeGreaterThan(2);
    const directions = await page.locator(".stop-card--arrivals .stop-card__titles").allInnerTexts();
    for (const text of directions) expect(text).toContain("To Staten Island");

    // Soonest first: the cards follow each stop's next bus, not distance.
    const ids = await page
      .locator(".stop-card--arrivals .stop-card__title-link")
      .evaluateAll((links) =>
        links.map((a) => decodeURIComponent((a as HTMLAnchorElement).pathname.split("/").pop()!)),
      );
    await expect
      .poll(
        async () => {
          const minutes = await page.locator(".stop-card--arrivals").evaluateAll((cards) =>
            cards.map((card) => {
              const nums = [...card.querySelectorAll(".arrival-time__number")]
                .map((el) => Number(el.textContent?.trim()))
                .filter((n) => Number.isFinite(n));
              return nums.length ? Math.min(...nums) : Number.POSITIVE_INFINITY;
            }),
          );
          if (minutes.length < 3) return false;
          let last = Number.NEGATIVE_INFINITY;
          for (const m of minutes) {
            if (!Number.isFinite(m)) return last !== Number.NEGATIVE_INFINITY;
            if (m < last) return false;
            last = m;
          }
          return true;
        },
        { timeout: 20_000 },
      )
      .toBe(true);
    const byDistance = requested[requested.length - 1];
    expect(ids).not.toEqual(byDistance.slice(0, ids.length));

    // Survives a reload.
    await page.reload();
    await expect(page.getByTestId("hub-note")).toBeVisible({ timeout: 20_000 });

    // One tap back to GPS (Nearby hides while locating; wait for storage to update).
    await page.getByTestId("hub-note").getByRole("button", { name: "Use my location" }).click();
    await expect
      .poll(async () => {
        const back = await page.evaluate(() =>
          JSON.parse(localStorage.getItem("statentransit.userLocation") ?? "null"),
        );
        return back?.source ?? null;
      })
      .toBe("gps");
    await expect(page.getByTestId("hub-note")).toHaveCount(0, { timeout: 20_000 });
    await expect(page.locator(".where-to-location-mode")).toHaveCount(0);
  });

  test("offered when location is off", async ({ page, context }) => {
    await context.clearPermissions();
    await page.addInitScript(() => {
      localStorage.removeItem("statentransit.userLocation");
      const error = { code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError;
      navigator.geolocation.getCurrentPosition = (_ok, no) => no?.(error);
      navigator.geolocation.watchPosition = (_ok, no) => {
        no?.(error);
        return 0;
      };
    });
    await mockMonitoring(page);
    await page.goto("/");
    await expect(page.getByText("Find your bus.")).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: "I’m in Manhattan", exact: true }).click();
    await expect(page.getByTestId("hub-note")).toBeVisible();
    await expect(page.locator(".stop-card--arrivals").first()).toBeVisible();
  });
});

test.describe("Downtown hub note layout", () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  async function seedHub(page: Page) {
    await page.addInitScript((hub) => {
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({
          lat: hub.lat,
          lon: hub.lon,
          at: new Date().toISOString(),
          source: "hub",
        }),
      );
    }, DOWNTOWN_HUB);
    await mockMonitoring(page);
    await page.goto("/");
    await expect(page.getByTestId("hub-note")).toBeVisible({ timeout: 20_000 });
  }

  test("desktop: near-stop name stays readable above Use my location", async ({ page }) => {
    await seedHub(page);
    const note = page.getByTestId("hub-note");
    await expect(note).toContainText("Broadway / Barclay St");

    const text = note.locator(".hub-note__text");
    const action = note.getByRole("button", { name: "Use my location" });
    const textBox = await text.boundingBox();
    const actionBox = await action.boundingBox();
    expect(textBox).not.toBeNull();
    expect(actionBox).not.toBeNull();
    expect(actionBox!.y).toBeGreaterThanOrEqual(textBox!.y + textBox!.height - 2);

    const barclay = text.getByText(/Barclay St/);
    const barclayBox = await barclay.boundingBox();
    expect(barclayBox).not.toBeNull();
    expect(barclayBox!.x + barclayBox!.width).toBeLessThanOrEqual(textBox!.x + textBox!.width + 1);
  });
});

import { expect, test, type Page } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";
import { directionButton, openInApp, pickDirection } from "./helpers/filters";

async function stopKeys(page: Page) {
  return page.evaluate(() => {
    const map = (
      document.querySelector(".network-map-host") as HTMLElement & {
        __maplibreMap?: import("maplibre-gl").Map;
      }
    ).__maplibreMap!;
    const src = map.getSource("network-stops") as {
      serialize: () => {
        data: { features: { properties?: { key?: string; dropOff?: number } }[] };
      };
    };
    return src.serialize().data.features.map((f) => ({
      key: String(f.properties?.key ?? ""),
      dropOff: f.properties?.dropOff === 1,
    }));
  });
}

function hasStop(
  rows: { key: string; dropOff: boolean }[],
  stopId: string,
) {
  return rows.find((row) => row.key.split("+").includes(stopId));
}

test.describe("direction drop-off stops", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("both ways hides drop-offs; a chosen direction shows that curb", async ({ page }) => {
    await mockNetworkMapApi(page);
    await page.goto("/");
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 20_000,
    });

    await pickDirection(page, "Both");
    await expect(async () => {
      const rows = await stopKeys(page);
      expect(hasStop(rows, "200537")).toEqual({ key: "200537", dropOff: false });
      expect(hasStop(rows, "200586")).toBeUndefined();
      expect(hasStop(rows, "400354")).toBeUndefined();
    }).toPass({ timeout: 20_000 });

    await pickDirection(page, "To Manhattan");
    await expect(async () => {
      const rows = await stopKeys(page);
      expect(hasStop(rows, "200537")?.dropOff).toBe(false);
      expect(hasStop(rows, "200586")).toBeUndefined();
      expect(hasStop(rows, "400354")).toEqual({ key: "400354", dropOff: true });
    }).toPass({ timeout: 20_000 });

    await pickDirection(page, "To Staten Island");
    await expect(async () => {
      const rows = await stopKeys(page);
      expect(hasStop(rows, "200537")).toBeUndefined();
      expect(hasStop(rows, "200586")).toEqual({ key: "200586", dropOff: true });
    }).toPass({ timeout: 20_000 });
  });

  test("a drop-off stop says so and lists buses due there", async ({ page }) => {
    await mockNetworkMapApi(page);
    await page.route("**/api/stops/200586", (route) =>
      route.fulfill({
        json: {
          id: "200586",
          code: "200586",
          name: "VICTORY BLVD/MANOR RD",
          lat: 40.6131,
          lon: -74.123,
          direction: null,
          routes: [],
        },
      }),
    );
    await page.route("**/api/stops/200586/monitoring", (route) =>
      route.fulfill({
        json: {
          stopCode: "200586",
          responseTimestamp: new Date().toISOString(),
          fetchedAt: new Date().toISOString(),
          arrivals: [
            {
              routeShortName: "SIM3C",
              directionId: 1,
              destinationName: "Port Richmond",
              minutesAway: 6,
              trackingState: "live",
              vehicleRef: "drop-1",
            },
          ],
          alerts: [],
        },
      }),
    );
    await page.goto("/stop/200586");
    await expect(page.locator(".stop-view .detail-meta")).toContainText("Drop-off only");
    await expect(page.locator(".stop-view .detail-meta")).toContainText("To Staten Island");
    await expect(page.locator(".stop-view .detail-meta")).toContainText("Stop 200586");
    await expect(page.locator(".stop-card--arrivals")).toContainText("SIM3C");
    await expect(page.locator(".stop-card--arrivals")).not.toContainText(
      "No SIM service in the next day.",
    );
  });

  test("a stop shared by both ways follows the direction button", async ({ page }) => {
    // SIM22 boards here toward Manhattan; SIM1C only drops off here from Manhattan.
    await mockNetworkMapApi(page);
    await page.route("**/api/stops/200371", (route) =>
      route.fulfill({
        json: {
          id: "200371",
          code: "200371",
          name: "RICHMOND AV/HYLAN BLVD",
          lat: 40.532,
          lon: -74.156,
          direction: null,
          routes: [],
        },
      }),
    );
    const bus = (route: string, directionId: 0 | 1, minutesAway: number) => ({
      routeShortName: route,
      directionId,
      destinationName: directionId === 0 ? "Midtown" : "Eltingville",
      minutesAway,
      trackingState: "live",
      vehicleRef: route,
    });
    await page.route("**/api/stops/200371/monitoring", (route) =>
      route.fulfill({
        json: {
          stopCode: "200371",
          responseTimestamp: new Date().toISOString(),
          fetchedAt: new Date().toISOString(),
          arrivals: [bus("SIM22", 0, 4), bus("SIM1C", 1, 9)],
          alerts: [],
        },
      }),
    );
    await page.goto("/");
    await pickDirection(page, "To Staten Island");
    await openInApp(page, "/stop/200371");
    const meta = page.locator(".stop-view .detail-meta");
    const rows = page.locator(".stop-card__rows");
    await expect(meta).toContainText("Drop-off only · To Staten Island");
    await expect(directionButton(page)).toHaveAccessibleName("Travel direction: To Staten Island");
    await expect(rows).toContainText("SIM1C");
    await expect(rows).not.toContainText("SIM22");

    await pickDirection(page, "To Manhattan");
    await expect(meta).not.toContainText("Drop-off only");
    await expect(meta).toContainText("To Manhattan");
    await expect(rows).toContainText("SIM22");
    await expect(rows).not.toContainText("SIM1C");
  });
});

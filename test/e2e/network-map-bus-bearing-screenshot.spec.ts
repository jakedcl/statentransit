import { mkdirSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const ARTIFACT_DIR = "/opt/cursor/artifacts";
const LINES = JSON.parse(
  readFileSync("src/data/network-map-lines.json", "utf8"),
) as {
  directionShapes: Record<string, Record<string, [number, number][]>>;
};

function shapeMid(
  route: string,
  directionId: "0" | "1",
): { lat: number; lon: number } {
  const poly = LINES.directionShapes[route][directionId];
  const [lat, lon] = poly[Math.floor(poly.length / 2)];
  return { lat, lon };
}

test("bus heading pointers snap to route shapes at zoom 15", async ({ page }) => {
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await mockNetworkMapApi(page);

  const sim8 = shapeMid("SIM8", "0");
  const sim3c = shapeMid("SIM3C", "0");

  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      json: {
        asOf: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        source: "fixture",
        routes: ["SIM8", "SIM3C"],
        vehicles: [
          {
            id: "bearing-bus-si",
            route: "SIM8",
            lineRef: "MTA NYCT_SIM8",
            directionId: 0,
            direction: "Midtown",
            lat: sim8.lat,
            lon: sim8.lon,
            bearing: 123,
            occupancy: null,
          },
          {
            id: "bearing-bus-city",
            route: "SIM3C",
            lineRef: "MTA NYCT_SIM3C",
            directionId: 0,
            direction: "Midtown",
            lat: sim3c.lat,
            lon: sim3c.lon,
            bearing: 200,
            occupancy: null,
          },
        ],
      },
    }),
  );

  await page.goto("/map");
  await page.waitForFunction(
    () =>
      document.querySelector(".network-map-host")?.getAttribute("data-map-lines") ===
      "maplibre",
    { timeout: 45_000 },
  );

  await page.evaluate(
    ({ lat, lon }) => {
      const host = document.querySelector(
        ".network-map-host",
      ) as HTMLElement & { __maplibreMap?: import("maplibre-gl").Map };
      host.__maplibreMap?.jumpTo({
        center: [lon, lat],
        zoom: 15,
        duration: 0,
      });
    },
    { lat: sim8.lat, lon: sim8.lon },
  );

  await page.waitForTimeout(800);
  await expect(page.locator(".bus-marker-bearing")).toHaveCount(2, {
    timeout: 15_000,
  });

  const rawGpsHidden = await page.evaluate(() => {
    const bearings = [...document.querySelectorAll(".bus-marker-bearing")].map(
      (el) => (el as HTMLElement).style.transform,
    );
    return bearings.every((t) => t.startsWith("rotate(") && !t.includes("123"));
  });
  expect(rawGpsHidden).toBe(true);

  await page.screenshot({
    path: `${ARTIFACT_DIR}/bus-bearing-z15-staten-island.png`,
    fullPage: false,
  });
});
import { expect, test } from "@playwright/test";
import { mockPlannerTrip, openPlannerTrip } from "./helpers/mock-planner";

type Camera = { lat: number; lon: number; zoom: number };

async function readCamera(page: import("@playwright/test").Page): Promise<Camera | null> {
  return page.evaluate(() => {
    const host = document.querySelector(".network-map-host") as
      | (HTMLElement & {
          __maplibreMap?: { getCenter(): { lat: number; lng: number }; getZoom(): number };
        })
      | null;
    const map = host?.__maplibreMap;
    if (!map) return null;
    const center = map.getCenter();
    return { lat: center.lat, lon: center.lng, zoom: map.getZoom() };
  });
}

test("Back from a stop restores the plan cards, sheet, scroll, and camera", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockPlannerTrip(page);
  await page.route("**/api/stops/*", (route) => {
    const id = new URL(route.request().url()).pathname.split("/").pop() ?? "";
    if (id === "monitoring") return route.fallback();
    return route.fulfill({
      json: {
        id,
        code: id,
        name: "Eltingville Transit Center",
        lat: 40.560594,
        lon: -74.171242,
        direction: null,
        routes: [{ id: "SIM4", shortName: "SIM4", longName: "", color: null, textColor: null }],
      },
    });
  });
  await page.route("**/api/stops/*/monitoring", (route) =>
    route.fulfill({
      json: {
        stopCode: "202097",
        responseTimestamp: "2027-01-05T11:55:00.000Z",
        fetchedAt: "2027-01-05T11:55:00.000Z",
        arrivals: [],
        alerts: [],
        canceledTripIds: [],
      },
    }),
  );
  await openPlannerTrip(page);
  const card = page.locator("article.plan-result").first();
  await expect(card).toBeVisible();
  await card.getByRole("button").click();
  await expect(card.getByRole("button")).toHaveAttribute("aria-expanded", "true");

  const sheet = page.locator(".sheet");
  await expect(sheet).toHaveAttribute("data-snap", "half");
  const main = page.locator("#main");
  const stopLink = card.getByRole("link").first();
  // Playwright scrolls a target into view before the click. Do that first so the
  // saved scroll position is the one Back has to restore.
  await stopLink.scrollIntoViewIfNeeded();
  await main.evaluate((el) => {
    el.scrollTop = Math.min(el.scrollHeight, el.scrollTop + 24);
  });
  const scrollBefore = await main.evaluate((el) => el.scrollTop);
  await expect.poll(() => readCamera(page)).not.toBeNull();
  const cameraBefore = (await readCamera(page))!;

  await stopLink.click();
  await expect(page).toHaveURL(/\/stop\//);
  await page.locator(".sheet__back").click();

  await expect(page).toHaveURL(/\/plan\?/);
  await expect(page.locator("article.plan-result").first()).toBeVisible();
  await expect(sheet).toHaveAttribute("data-snap", "half");
  if (scrollBefore > 0) {
    await expect
      .poll(async () => main.evaluate((el) => el.scrollTop))
      .toBeGreaterThan(scrollBefore - 2);
  }
  await expect
    .poll(async () => {
      const camera = await readCamera(page);
      if (!camera) return false;
      return (
        Math.abs(camera.lat - cameraBefore.lat) < 0.0002 &&
        Math.abs(camera.lon - cameraBefore.lon) < 0.0002 &&
        Math.abs(camera.zoom - cameraBefore.zoom) < 0.05
      );
    })
    .toBe(true);
});

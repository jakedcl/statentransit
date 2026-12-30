import { expect, test } from "@playwright/test";
import path from "node:path";
import { mockGtfsGeoApi, mockNetworkMapApi } from "./helpers/mock-network-map-api";

const ARTIFACTS = "/opt/cursor/artifacts";
const TAG = process.env.MAP_FRAMING_TAG ?? "after";

async function mockHome(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    localStorage.removeItem("statentransit.userLocation");
  });
  await mockNetworkMapApi(page);
  await mockGtfsGeoApi(page);
  await page.route("**/api/health", (route) =>
    route.fulfill({ json: { ok: true, fixtureMode: true, scheduleReliable: true } }),
  );
}

async function captureLoadFrames(
  page: import("@playwright/test").Page,
  label: string,
  goto: () => Promise<void>,
) {
  const targets = [
    { at: "0s", ms: 0 },
    { at: "1s", ms: 1000 },
    { at: "3s", ms: 3000 },
  ] as const;
  const t0 = Date.now();
  await goto();
  await expect(page.locator(".network-map-host")).toBeVisible({ timeout: 25_000 });
  for (const { at, ms } of targets) {
    const wait = ms - (Date.now() - t0);
    if (wait > 0) await page.waitForTimeout(wait);
    await page.screenshot({
      path: path.join(ARTIFACTS, `map-framing-${TAG}-${label}-${at}.png`),
      fullPage: false,
    });
  }
}

test.describe.configure({ timeout: 90_000 });

test.describe("map framing load screenshots", () => {
  test("desktop 1440x900", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockHome(page);
    await captureLoadFrames(page, "desktop-1440x900", () =>
      page.goto("/", { waitUntil: "commit" }),
    );
  });

  test.describe("phone", () => {
    test.use({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });

    test("390x844", async ({ page }) => {
      await mockHome(page);
      await captureLoadFrames(page, "phone-390x844", () =>
        page.goto("/", { waitUntil: "commit" }),
      );
    });
  });

  test("embed ~900x560", async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 560 });
    await mockHome(page);
    await captureLoadFrames(page, "embed-900x560", () =>
      page.goto("/?embed=1", { waitUntil: "commit" }),
    );
  });
});
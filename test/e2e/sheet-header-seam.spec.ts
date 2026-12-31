import { expect, test, type Page } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

async function openHome(page: Page) {
  await mockNetworkMapApi(page);
  await page.route("**/api/health", (route) =>
    route.fulfill({ json: { fixtureMode: false, scheduleReliable: true } }),
  );
  await page.goto("/");
  await expect(page.locator(".arrivals-panel-chrome")).toBeVisible();
}

async function assertChromeBandBehindHandle(page: Page) {
  const sheet = page.locator(".sheet");
  const style = await sheet.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      image: cs.backgroundImage,
      size: cs.backgroundSize,
      color: cs.backgroundColor,
    };
  });
  // The handle and sticky brand chrome are separate boxes. A fractional join
  // used to show the light sheet surface as a hairline, so the sheet paints a
  // chrome band behind that join.
  expect(style.image).toContain("linear-gradient");
  expect(style.image).toContain("31, 95, 191");
  expect(style.color).toBe("rgb(244, 244, 242)");
  const bandPx = Number.parseFloat(style.size.split(" ")[1] ?? "0");
  const handle = page.locator(".sheet__handle");
  if (await handle.count()) {
    const handleH = await handle.evaluate((el) => el.getBoundingClientRect().height);
    expect(bandPx).toBeGreaterThan(handleH);
    const handleBox = (await handle.boundingBox())!;
    const chromeBox = (await page.locator(".arrivals-panel-chrome").boundingBox())!;
    expect(Math.abs(chromeBox.y - (handleBox.y + handleBox.height))).toBeLessThan(1.5);
  } else {
    expect(bandPx).toBeGreaterThan(32);
  }
}

const PHONE_SIZES = [
  { width: 360, height: 780 },
  { width: 390, height: 844 },
  { width: 402, height: 874 },
  { width: 430, height: 932 },
  { width: 440, height: 956 },
] as const;

for (const size of PHONE_SIZES) {
  test(`sheet paints chrome behind the header join at ${size.width}x${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await openHome(page);
    await expect(page.locator(".sheet__handle")).toBeVisible();
    await assertChromeBandBehindHandle(page);
  });
}

test("desktop sidebar paints chrome behind the brand header", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openHome(page);
  await expect(page.locator(".sheet__handle")).toHaveCount(0);
  await assertChromeBandBehindHandle(page);
});

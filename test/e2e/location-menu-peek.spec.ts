import { expect, test, type Page } from "@playwright/test";
import { homeLocationButton } from "./helpers/home-location";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

async function openHome(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({ lat: 40.6149, lon: -74.1345, at: new Date().toISOString(), source: "gps" }),
    );
  });
  await mockNetworkMapApi(page);
  await page.goto("/");
  await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
    timeout: 20_000,
  });
}

async function collapseSheet(page: Page) {
  const handle = (await page.locator(".sheet__handle").boundingBox())!;
  const x = handle.x + handle.width / 2;
  await page.mouse.move(x, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, 835, { steps: 12 });
  await page.mouse.up();
  await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "peek");
  await expect(page.locator("[data-sheet-moving]")).toHaveCount(0);
}

async function expectMenuOnScreen(page: Page) {
  for (const name of ["Use my location", "Pick another spot"]) {
    await expect(page.getByRole("menuitem", { name })).toBeInViewport({ ratio: 1 });
  }
}

test("the location menu opens on screen with the sheet collapsed, every time", async ({ page }) => {
  await openHome(page);
  await collapseSheet(page);
  for (let i = 0; i < 3; i += 1) {
    await homeLocationButton(page).tap();
    await expectMenuOnScreen(page);
    await homeLocationButton(page).tap();
    await expect(page.locator("#location-menu")).toHaveCount(0);
    // It was collapsed before, so it goes back.
    await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "peek");
  }
});

test("the location button leaves the spot picker and shows the menu", async ({ page }) => {
  await openHome(page);
  await collapseSheet(page);
  await homeLocationButton(page).tap();
  await page.getByRole("menuitem", { name: "Pick another spot" }).tap();
  const picker = page.getByRole("dialog", { name: "Pick another spot" });
  await expect(picker).toBeVisible();
  await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "peek");

  await homeLocationButton(page).tap();
  await expect(picker).toHaveCount(0);
  await expect(page.locator(".network-location-pick")).toHaveCount(0);
  await expectMenuOnScreen(page);
});

test("the clock opens on screen with the sheet collapsed or a spot being picked", async ({
  page,
}) => {
  await openHome(page);
  const clock = page.getByRole("button", { name: "Choose date and time" });
  const show = page.locator("#schedule-picker").getByRole("button", { name: "Show schedule" });
  await collapseSheet(page);
  await clock.tap();
  await expect(show).toBeInViewport({ ratio: 1 });
  await clock.tap();
  await expect(page.locator("#schedule-picker")).toHaveCount(0);

  await homeLocationButton(page).tap();
  await page.getByRole("menuitem", { name: "Pick another spot" }).tap();
  await expect(page.locator(".sheet")).toHaveAttribute("data-snap", "peek");
  await clock.tap();
  await expect(page.getByRole("dialog", { name: "Pick another spot" })).toHaveCount(0);
  await expect(show).toBeInViewport({ ratio: 1 });
});

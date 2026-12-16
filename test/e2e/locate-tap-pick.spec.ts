import { expect, test, type Page } from "@playwright/test";
import { homeLocationButton } from "./helpers/home-location";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const SI_HOME = { lat: 40.6149, lon: -74.1345 };

async function setup(page: Page) {
  await page.addInitScript((home) => {
    if (sessionStorage.getItem("tap-pick-seeded")) return;
    sessionStorage.setItem("tap-pick-seeded", "1");
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({ ...home, at: new Date().toISOString(), source: "gps" }),
    );
  }, SI_HOME);
  await mockNetworkMapApi(page);
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({ json: { asOf: new Date().toISOString(), vehicles: [], routes: [] } }),
  );
  await page.goto("/");
  await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
    timeout: 20_000,
  });
}

async function clickButton(page: Page, locator: ReturnType<Page["getByRole"]>) {
  await locator.evaluate((el) => (el as HTMLButtonElement).click());
}

async function openCustomPicker(page: Page) {
  await homeLocationButton(page).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await clickButton(page, page.getByRole("menuitem", { name: "Set custom location" }));
  await expect(page.getByRole("dialog", { name: "Set custom location" })).toBeVisible();
}

function customPickerDialog(page: Page) {
  return page.getByRole("dialog", { name: "Set custom location" });
}

/** Screen point -> map coordinates, as MapLibre would place a tap there. */
async function lngLatAt(page: Page, x: number, y: number) {
  return page.evaluate(
    ([px, py]) => {
      const host = document.querySelector(".network-map-host") as HTMLElement & {
        __maplibreMap?: import("maplibre-gl").Map;
      };
      const map = host.__maplibreMap!;
      const rect = map.getCanvas().getBoundingClientRect();
      const ll = map.unproject([px - rect.left, py - rect.top]);
      return { lat: ll.lat, lon: ll.lng };
    },
    [x, y],
  );
}

async function pinScreenPosition(page: Page) {
  const box = await page.locator(".network-location-pick").boundingBox();
  return box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : null;
}

test.describe("custom location: tap to set, sheet out of the way", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

  test("tapping the map moves the pin and the sheet collapses, then comes back on confirm", async ({
    page,
  }) => {
    await setup(page);
    const sheet = page.locator(".sheet");
    await expect(sheet).toHaveAttribute("data-snap", "half");

    await openCustomPicker(page);
    await expect(sheet).toHaveAttribute("data-snap", "peek");
    await expect(page.getByText("Tap the map or drag the pin, then confirm.")).toBeVisible();
    await expect(page.locator(".network-location-pick")).toBeVisible();

    // Let the map settle on the seed point before tapping.
    await page.waitForTimeout(800);
    const tap = { x: 90, y: 520 };
    const expected = await lngLatAt(page, tap.x, tap.y);
    await page.mouse.click(tap.x, tap.y);

    await expect
      .poll(async () => {
        const pos = await pinScreenPosition(page);
        return pos ? Math.hypot(pos.x - tap.x, pos.y - tap.y) : Infinity;
      })
      .toBeLessThan(4);
    // A tap on the map while picking never navigates away (no stop or route opened).
    await expect(page).toHaveURL(/\/$/);

    await clickButton(page, customPickerDialog(page).getByRole("button", { name: "Use this spot" }));
    await expect(page.getByRole("dialog", { name: "Set custom location" })).toHaveCount(0);
    await expect(sheet).toHaveAttribute("data-snap", "half");
    const note = page.getByTestId("hub-note");
    await expect(note).toBeVisible();
    await expect(note).toContainText("Custom location");
    await expect(note.getByRole("button", { name: "Use my location" })).toBeVisible();
    await expect(page.locator(".where-to-location-mode")).toHaveCount(0);

    const stored = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("statentransit.userLocation") ?? "null"),
    );
    expect(stored.source).toBe("custom");
    expect(stored.lat).toBeCloseTo(expected.lat, 4);
    expect(stored.lon).toBeCloseTo(expected.lon, 4);
  });

  test("cancel puts the sheet back where it was", async ({ page }) => {
    await setup(page);
    const sheet = page.locator(".sheet");
    await page.getByRole("button", { name: /Resize panel/ }).click();
    await expect(sheet).toHaveAttribute("data-snap", "full");
    // Map controls hide at full; the handle cycles on to peek. Start the picker from there.
    await page.getByRole("button", { name: /Resize panel/ }).click();
    await expect(sheet).toHaveAttribute("data-snap", "peek");

    await openCustomPicker(page);
    await expect(sheet).toHaveAttribute("data-snap", "peek");
    await clickButton(page, customPickerDialog(page).getByRole("button", { name: "Cancel" }));
    await expect(sheet).toHaveAttribute("data-snap", "peek");

    await page.getByRole("button", { name: /Resize panel/ }).click();
    await expect(sheet).toHaveAttribute("data-snap", "half");
    await openCustomPicker(page);
    await expect(sheet).toHaveAttribute("data-snap", "peek");
    await clickButton(page, customPickerDialog(page).getByRole("button", { name: "Close", exact: true }));
    await expect(sheet).toHaveAttribute("data-snap", "half");
    const stored = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("statentransit.userLocation") ?? "null"),
    );
    expect(stored.source).toBe("gps");
  });
});

test("desktop: picking a location leaves the sidebar alone", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setup(page);
  const sheet = page.locator(".sheet");
  const snapBefore = await sheet.getAttribute("data-snap");
  await openCustomPicker(page);
  await expect(sheet).toHaveAttribute("data-snap", snapBefore ?? "half");
});

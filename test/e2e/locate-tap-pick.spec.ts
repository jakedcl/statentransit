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
  await clickButton(page, page.getByRole("menuitem", { name: "Pick another spot" }));
  await expect(page.getByRole("dialog", { name: "Pick another spot" })).toBeVisible();
}

function customPickerDialog(page: Page) {
  return page.getByRole("dialog", { name: "Pick another spot" });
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

/** The center of the dot is the spot it saves. */
async function dotScreenPosition(page: Page) {
  const box = await page.locator(".network-location-pick").boundingBox();
  return box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : null;
}

test.describe("custom location: tap to set, sheet out of the way", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

  test("tapping the map moves the dot and the sheet collapses, then comes back on confirm", async ({
    page,
  }) => {
    await setup(page);
    const sheet = page.locator(".sheet");
    await expect(sheet).toHaveAttribute("data-snap", "half");

    await openCustomPicker(page);
    await expect(sheet).toHaveAttribute("data-snap", "peek");
    await expect(page.getByText("Tap the map or drag the blue dot, then confirm.")).toBeVisible();
    await expect(page.locator(".network-location-pick")).toBeVisible();

    await expect(page.locator(".network-location-pick .network-user-location__halo"))
      .toHaveCSS("animation-name", "user-location-halo");
    // Measure the tap once the sheet and the camera have both stopped moving.
    await expect(page.locator("[data-sheet-moving]")).toHaveCount(0);
    await page.waitForFunction(() => {
      const host = document.querySelector(".network-map-host") as HTMLElement & {
        __maplibreMap?: import("maplibre-gl").Map;
      };
      const map = host.__maplibreMap;
      return map && !map.isMoving() && Math.abs(map.getZoom() - 14) < 0.01;
    });
    const tap = { x: 90, y: 520 };
    const expected = await lngLatAt(page, tap.x, tap.y);
    await page.mouse.click(tap.x, tap.y);

    await expect
      .poll(async () => {
        const pos = await dotScreenPosition(page);
        return pos ? Math.hypot(pos.x - tap.x, pos.y - tap.y) : Infinity;
      })
      .toBeLessThan(2);
    // A tap on the map while picking never navigates away (no stop or route opened).
    await expect(page).toHaveURL(/\/$/);

    await clickButton(page, customPickerDialog(page).getByRole("button", { name: "Use this spot" }));
    await expect(page.getByRole("dialog", { name: "Pick another spot" })).toHaveCount(0);
    await expect(sheet).toHaveAttribute("data-snap", "half");
    const label = page.getByTestId("nearby-stops-location");
    await expect(label).toBeVisible();
    await expect(page.getByTestId("hub-note")).toHaveCount(0);
    await expect(page.locator(".where-to-location-mode")).toHaveCount(0);

    const stored = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("statentransit.userLocation") ?? "null"),
    );
    expect(stored.source).toBe("custom");
    expect(stored.lat).toBeCloseTo(expected.lat, 4);
    expect(stored.lon).toBeCloseTo(expected.lon, 4);
  });

  for (const height of [812, 667]) {
    test(`the dot starts in the clear between the card and the sheet (375x${height})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height });
      await setup(page);
      await openCustomPicker(page);
      await expect(customPickerDialog(page).getByRole("button", { name: /Downtown/ })).toBeVisible();
      await expect
        .poll(async () => {
          const dot = await dotScreenPosition(page);
          const card = await customPickerDialog(page).boundingBox();
          const sheet = await page.locator(".sheet").boundingBox();
          if (!dot || !card || !sheet) return -1;
          return Math.min(dot.y - (card.y + card.height), sheet.y - dot.y);
        })
        .toBeGreaterThan(22);
    });
  }

  test("the old spot goes gray while picking a new one, and is back to normal after", async ({
    page,
  }) => {
    await setup(page);
    const pick = async () => {
      await openCustomPicker(page);
      await expect(page.locator(".network-location-pick")).toBeVisible();
      await page.waitForTimeout(800);
    };
    const useSpot = () =>
      clickButton(page, customPickerDialog(page).getByRole("button", { name: "Use this spot" }));
    const old = page.locator(".map-marker-custom-location");

    await pick();
    await expect(old).toHaveCount(0);
    await page.mouse.click(90, 520);
    await useSpot();
    await expect(old).toHaveCSS("filter", "none");

    await pick();
    await expect(old).toHaveCSS("filter", /grayscale/);
    // Buses let the tap through to the map while picking.
    await page.evaluate(() => {
      const bus = document.createElement("div");
      bus.className = "bus-marker bus-marker--clickable probe";
      document.querySelector(".network-map-host .maplibregl-canvas-container")!.append(bus);
    });
    await expect(page.locator(".bus-marker.probe")).toHaveCSS("pointer-events", "none");
    await page.mouse.click(260, 420);
    await expect(old.locator(".network-user-location__halo")).toBeHidden();
    await expect.poll(async () => (await dotScreenPosition(page))?.x).toBeCloseTo(260, 0);
    // Grab just outside the visible dot, within its larger touch target.
    await page.mouse.move(276, 420);
    await page.mouse.down();
    await page.mouse.move(236, 460, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => (await dotScreenPosition(page))?.x).toBeCloseTo(220, 0);
    await expect(old).toHaveCount(1);
    await useSpot();
    await expect(page.locator(".network-location-pick")).toHaveCount(0);
    await expect(old).toHaveCSS("filter", "none");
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

import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const flatiron = { latitude: 40.741, longitude: -73.9897 };
const college = { label: "College of Staten Island", lat: 40.608772, lon: -74.153263 };
const campus = {
  label: "Campus Loop Road at the College of Staten Island Main Entrance", lat: 40.6025, lon: -74.1500,
};

async function mockPlanner(page: Page) {
  await mockNetworkMapApi(page);
  await page.route("**/api/routes/nearby?*", (route) =>
    route.fulfill({ json: { placeLabel: "Flatiron", results: [] } }),
  );
  await page.route("**/api/geocode/stops?*", (route) =>
    route.fulfill({ json: { results: [] } }),
  );
  await page.route("**/api/geocode?*", (route) =>
    route.fulfill({ json: { results: [college, campus] } }),
  );
  await page.route("**/api/trip/plan?*", (route) =>
    route.fulfill({ json: { options: [{
      routeShortName: "SIM33C", directionId: 0, patternId: "test",
      boardStopId: "1", boardStopName: "E 23 ST/BROADWAY",
      alightStopId: "2", alightStopName: "VICTORY BLVD/WILLOWBROOK PARK",
      boardLat: flatiron.latitude, boardLon: flatiron.longitude,
      alightLat: college.lat, alightLon: college.lon,
      walkToMinutes: 4, rideMinutesEstimate: 51, walkFromMinutes: 9,
      waitMinutes: 4, totalMinutesEstimate: 68, nextArrivals: [],
      pathCoords: [], pathStopIds: [],
    }] } }),
  );
  await page.route("**/api/routes/*/vehicles", (route) =>
    route.fulfill({ json: { vehicles: [] } }),
  );
}

async function expectAxeClear(page: Page, state: string) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect.soft(violations.filter(({ impact }) => impact === "serious" || impact === "critical")
    .map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) })), state).toEqual([]);
}

test("planner has no serious or critical axe violations with empty fields, suggestions or a result", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.context().setGeolocation(flatiron);
  await page.context().grantPermissions(["geolocation"]);
  await mockPlanner(page);
  await page.goto("/plan");
  const from = page.getByRole("combobox", { name: "From" });
  const to = page.getByRole("combobox", { name: "To" });
  await expect(from).toHaveValue("Flatiron", { timeout: 15_000 });
  await expect(to).toHaveAttribute("aria-expanded", "false");
  await from.fill("");
  await expectAxeClear(page, "empty planner");

  await page.getByRole("button", { name: "Use my current location" }).click();
  await expect(from).toHaveValue("Flatiron", { timeout: 15_000 });
  await to.fill("College");
  const popup = page.getByRole("listbox", { name: "To suggestions" });
  await expect(popup.getByRole("option")).toHaveCount(2);
  await expect(to).toHaveAttribute("aria-controls", "plan-suggestions");
  await expect(from).toHaveAttribute("aria-expanded", "false");
  await expect(to).toHaveAttribute("aria-expanded", "true");
  const swap = (await page.getByRole("button", { name: "Swap start and destination" }).boundingBox())!;
  expect(swap.x + swap.width).toBeLessThanOrEqual(378);
  await expect(page.getByText("2 suggestions", { exact: true })).toBeVisible();
  await to.press("ArrowDown");
  await expect(to).toBeFocused();
  await expect(to).toHaveAttribute("aria-activedescendant", "plan-suggestions-0");
  await expect(popup.getByRole("option", { selected: true })).toHaveText(/College of Staten Island/i);
  await expectAxeClear(page, "suggestions");

  await to.press("Escape");
  await expect(popup).toBeHidden();
  await expect(to).not.toHaveAttribute("aria-activedescendant");
  await expect(to).toHaveValue("College");
  await to.fill("College of");
  await expect(popup.getByRole("option")).toHaveCount(2);
  await to.press("ArrowDown");
  await to.press("ArrowDown");
  await to.press("ArrowUp");
  await to.press("Enter");
  await expect(to).toBeFocused();
  await expect(to).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".plan-result").getByText("SIM33C", { exact: true })).toBeVisible();
  await expectAxeClear(page, "result");
});

test("From remains editable while location is pending, and Tab closes its popup", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = () => {};
  });
  await mockPlanner(page);
  await page.goto("/plan");
  const from = page.getByRole("combobox", { name: "From" });
  await expect(page.getByRole("button", { name: "Locating…" })).toBeDisabled();
  await expect(from).toHaveValue("");
  await expect(from).toBeEditable();
  await from.pressSequentially("Flatiron");
  await expect(from).toBeFocused();
  await expect(from).toHaveValue("Flatiron");
  const popup = page.getByRole("listbox", { name: "From suggestions" });
  await expect(popup.getByRole("option")).toHaveCount(2);
  await from.press("Tab");
  await expect(page.getByRole("combobox", { name: "To" })).toBeFocused();
  await expect(popup).toBeHidden();
});

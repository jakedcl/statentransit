import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";
import { mockPlanner as mockPlannerSchedule } from "./helpers/mock-planner";

const eltingville = { latitude: 40.560594, longitude: -74.171242 };
const midtown = { label: "W 42 St / 8 Av", lat: 40.757575, lon: -73.990464 };
const midtownAlt = {
  label: "W 42 St / 8 Av Midtown entrance", lat: 40.7574, lon: -73.9902,
};

async function mockPlanner(page: Page) {
  await mockNetworkMapApi(page);
  await mockPlannerSchedule(page);
  await page.clock.setFixedTime(new Date("2027-01-05T11:55:00.000Z"));
  await page.route("**/api/routes/nearby?*", (route) =>
    route.fulfill({ json: { placeLabel: "Eltingville", results: [] } }),
  );
  await page.route("**/api/geocode/stops?*", (route) =>
    route.fulfill({ json: { results: [] } }),
  );
  await page.route("**/api/geocode?*", (route) =>
    route.fulfill({ json: { results: [midtown, midtownAlt] } }),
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
  await page.context().setGeolocation(eltingville);
  await page.context().grantPermissions(["geolocation"]);
  await mockPlanner(page);
  await page.goto("/plan");
  const from = page.getByRole("combobox", { name: "From" });
  const to = page.getByRole("combobox", { name: "To" });
  await expect(from).toHaveValue("Eltingville", { timeout: 15_000 });
  await expect(to).toBeFocused();
  await expect(to).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("listbox", { name: "To suggestions" }).getByRole("option").first()).toBeVisible();
  await expectAxeClear(page, "focus suggestions");
  await from.fill("");
  await expectAxeClear(page, "empty planner");

  await page.getByRole("button", { name: "Use my current location" }).click();
  await expect(from).toHaveValue("Eltingville", { timeout: 15_000 });
  await to.fill("Midtown");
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
  await expect(popup.getByRole("option", { selected: true })).toHaveText(/W 42 St/i);
  await expectAxeClear(page, "suggestions");

  await to.press("Escape");
  await expect(popup).toBeHidden();
  await expect(to).not.toHaveAttribute("aria-activedescendant");
  await expect(to).toHaveValue("Midtown");
  await to.fill("W 42");
  await expect(popup.getByRole("option")).toHaveCount(2);
  await to.press("ArrowDown");
  await to.press("ArrowDown");
  await to.press("ArrowUp");
  await to.press("Enter");
  await expect(to).toBeFocused();
  await expect(to).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("article.plan-result").first()).toBeVisible();
  await expectAxeClear(page, "result");
});

test("about page has no serious or critical axe violations", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockNetworkMapApi(page);
  await page.route("**/api/health", (route) =>
    route.fulfill({
      json: {
        fixtureMode: false,
        scheduleCoverageEnd: "20270327",
        agencies: {
          siferry: { feedEndDate: "20280117" },
          nycferry: { feedEndDate: "20271231" },
        },
      },
    }),
  );
  await page.goto("/about");
  await expect(page.getByRole("heading", { name: "About" })).toBeVisible();
  await expectAxeClear(page, "about");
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

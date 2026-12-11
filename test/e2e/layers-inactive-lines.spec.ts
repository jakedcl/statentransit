import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const ARTIFACT_DIR = "/opt/cursor/artifacts";

test("Inactive lines pill persists and idle lines stay pickable in the line filter", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockNetworkMapApi(page);
  await page.route("**/api/health", (r) => r.fulfill({ json: { fixtureMode: false } }));
  await page.route("**/api/vehicles", (r) =>
    r.fulfill({
      json: {
        asOf: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        source: "fixture",
        routes: [],
        vehicles: [
          { id: "b22", route: "SIM22", lat: 40.61, lon: -74.12, directionId: 0, bearing: 90 },
        ],
      },
    }),
  );
  await page.route("**/api/routes/active*", (r) =>
    r.fulfill({ json: { asOf: new Date().toISOString(), windowMinutes: 30, routes: [] } }),
  );

  await page.goto("/");
  await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
    timeout: 20_000,
  });
  await page.getByRole("button", { name: "Map layers" }).click();
  const panel = page.getByRole("group", { name: "Map layers" });
  const inactivePill = panel.getByRole("button", { name: "Inactive lines", exact: true });
  await expect(inactivePill).toHaveAttribute("aria-pressed", "false");
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  await page.screenshot({
    path: `${ARTIFACT_DIR}/layers-show-inactive-lines-toggle.png`,
    fullPage: false,
  });

  // The legend shows idle lines grey; the filter picker keeps them pickable.
  await expect(panel.locator('.layers-line[data-route="SIM1"]')).toHaveClass(/layers-line--idle/);
  await panel.getByRole("button", { name: /^Filter lines/ }).click();
  const picker = page.getByRole("group", { name: "Filter lines" });
  const idle = picker.getByRole("button", { name: "SIM1", exact: true });
  await expect(idle).toHaveClass(/layers-line--idle/);
  await idle.click();
  await expect(idle).toHaveAttribute("aria-pressed", "true");
  await picker.getByRole("button", { name: "Show all" }).click();
  await picker.getByRole("button", { name: "Done" }).click();
  await expect(panel).toBeVisible();

  await inactivePill.click();
  await expect(inactivePill).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.evaluate(() => localStorage.getItem("statentransit.showInactiveLines")),
  ).resolves.toBe("true");
});
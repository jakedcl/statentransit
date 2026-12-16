import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const ARTIFACT_DIR = "/opt/cursor/artifacts";

test("Show inactive lines toggle persists and idle lines stay pickable in layers", async ({
  page,
}) => {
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
  const inactiveToggle = page.getByRole("switch", { name: "Show inactive lines" });
  await expect(inactiveToggle).toHaveAttribute("aria-checked", "false");
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  await page.screenshot({
    path: `${ARTIFACT_DIR}/layers-show-inactive-lines-toggle.png`,
    fullPage: false,
  });

  await page.getByRole("button", { name: "Map layers" }).click();
  const panel = page.getByRole("group", { name: "Map layers" });
  await expect(panel.getByRole("switch", { name: "Show inactive lines" })).toHaveCount(0);

  const idle = panel.getByRole("button", { name: "SIM1", exact: true });
  await expect(idle).toHaveClass(/layers-line--idle/);
  await idle.click();
  await expect(idle).toHaveAttribute("aria-pressed", "true");
  await panel.getByRole("button", { name: "Show all lines" }).click();
  await expect(idle).toHaveAttribute("aria-pressed", "false");
  await panel.getByRole("button", { name: "Close layers" }).click();

  await inactiveToggle.click();
  await expect(inactiveToggle).toHaveAttribute("aria-checked", "true");
  await expect(
    page.evaluate(() => localStorage.getItem("statentransit.showInactiveLines")),
  ).resolves.toBe("true");
});
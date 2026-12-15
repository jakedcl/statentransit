import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

test.describe("favorites-only filter note (mobile)", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("persisted favorites mode shows a home note and clears", async ({ page }) => {
    await mockNetworkMapApi(page);
    await page.addInitScript(() => {
      localStorage.setItem("st.favoriteRoutes", JSON.stringify(["SIM8"]));
      localStorage.setItem("statentransit.showFavoritesOnly", "true");
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({ lat: 40.6149, lon: -74.1345, at: new Date().toISOString() }),
      );
    });
    await page.goto("/");
    const note = page.getByTestId("favorites-only-filter-note");
    await expect(note).toBeVisible({ timeout: 20_000 });
    await expect(note).toContainText("Favorite lines only");

    await note.getByRole("button", { name: "Show all lines" }).click();
    await expect(note).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("statentransit.showFavoritesOnly"))).toBe(
      "false",
    );
  });
});
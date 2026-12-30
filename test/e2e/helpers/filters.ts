import { expect, type Page } from "@playwright/test";

/** The map's direction button (its name says the direction shown). */
export const directionButton = (page: Page) =>
  page.getByTestId("map-filter-bar").getByRole("button", { name: /^Travel direction: / });

/** Taps the direction button until it shows `label`. Filters are not stored, so tests pick them. */
export async function pickDirection(
  page: Page,
  label: "Both" | "To Manhattan" | "To Staten Island",
): Promise<void> {
  const button = directionButton(page);
  await expect(button).toBeVisible({ timeout: 20_000 });
  for (let i = 0; i < 3; i++) {
    const now = await button.getAttribute("aria-label");
    if (now === `Travel direction: ${label}`) return;
    await button.click();
    await expect(button).not.toHaveAttribute("aria-label", now!);
  }
  await expect(button).toHaveAccessibleName(`Travel direction: ${label}`);
}

/** Turns on "Show only my favorite lines" from the map (needs a saved favorite line). */
export async function showFavoritesOnly(page: Page): Promise<void> {
  const button = page.getByRole("button", { name: "Show only my favorite lines", exact: true });
  await button.click({ timeout: 20_000 });
  await expect(button).toHaveAttribute("aria-pressed", "true");
}

/** Follows a link inside the running app; `page.goto` would reload it and clear the filters. */
export async function openInApp(page: Page, path: string): Promise<void> {
  await page.evaluate((to) => window.history.pushState(null, "", to), path);
}

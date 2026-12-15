import { expect, type Locator, type Page } from "@playwright/test";

/** Opens the compact Map layers card (line chips filter in place). */
export async function openLayersPanel(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: "Map layers", exact: true }).click();
  const panel = page.getByRole("group", { name: "Map layers" });
  await expect(panel).toBeVisible();
  return panel;
}
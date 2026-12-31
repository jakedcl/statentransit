import { expect, type Locator, type Page } from "@playwright/test";

/** Opens the compact Map layers card (line chips filter in place). */
export async function openLayersPanel(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: "Choose lines", exact: true }).click();
  const panel = page.getByRole("group", { name: "Choose lines" });
  await expect(panel).toBeVisible();
  return panel;
}

/** Turns "Show buses not running now" on or off, leaving the Choose lines card closed. */
export async function setShowIdleLines(page: Page, on: boolean): Promise<void> {
  const panel = await openLayersPanel(page);
  const toggle = panel.getByRole("switch", { name: "Show buses not running now" });
  if ((await toggle.getAttribute("aria-checked")) !== String(on)) await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", String(on));
  await panel.getByRole("button", { name: "Close layers" }).click();
}

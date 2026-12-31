import { expect, type Locator, type Page } from "@playwright/test";

/** Opens the compact Map layers card (line chips filter in place). */
export async function openLayersPanel(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: "Highlight lines", exact: true }).click();
  const panel = page.getByRole("group", { name: "Highlight lines" });
  await expect(panel).toBeVisible();
  return panel;
}

/** Turns "Show all route colors" on or off, leaving the Highlight lines card closed. */
export async function setShowIdleLines(page: Page, on: boolean): Promise<void> {
  const panel = await openLayersPanel(page);
  const toggle = panel.getByRole("switch", { name: "Show all route colors" });
  if ((await toggle.getAttribute("aria-checked")) !== String(on)) await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", String(on));
  await panel.getByRole("button", { name: "Close layers" }).click();
}

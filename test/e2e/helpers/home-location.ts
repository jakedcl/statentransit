import { expect, type Page } from "@playwright/test";

export function homeLocationButton(page: Page) {
  return page
    .locator(".where-to-row__tools")
    .getByRole("button", { name: "Location options" });
}

export async function chooseMyLocation(page: Page) {
  await homeLocationButton(page).click();
  const item = page.getByRole("menuitem", {
    name: /^(Use my location|Reset to my location)$/,
  });
  await expect(item).toBeVisible();
  await item.click();
}

export async function chooseLocationMenuItem(page: Page, name: string | RegExp) {
  await homeLocationButton(page).click();
  const item = page.getByRole("menuitem", { name });
  await expect(item).toBeVisible();
  await item.click();
}
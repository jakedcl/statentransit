import type { Page } from "@playwright/test";

export function homeLocationButton(page: Page) {
  return page
    .locator(".where-to-row__tools")
    .getByRole("button", { name: /^(Use my location|Location options)$/ });
}
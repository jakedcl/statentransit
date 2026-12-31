import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem("statentransit.userLocation"));
  await mockNetworkMapApi(page);
});

test("home says the app is unofficial and links to the form", async ({ page }) => {
  await page.goto("/");
  const footer = page.locator(".home-footer");
  await expect(footer).toContainText("Not run by the MTA, NYC DOT, or NYC Ferry");
  await footer.getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole("heading", { name: "Privacy" })).toBeVisible();
  await page.getByRole("link", { name: "About" }).click();
  await expect(page).toHaveURL(/\/about$/);
  await expect(page.getByRole("heading", { name: "What SimBus covers" })).toBeVisible();
  await expect(page.getByText(/MTA Bus Time/)).toBeVisible();
  await expect(page.getByText(/NYC DOT published schedule/)).toBeVisible();
  await expect(page.getByText(/NYC Ferry \/ Connexionz/)).toBeVisible();
  await expect(page.getByText(/Scheduled/)).toBeVisible();
  await expect(
    page.getByRole("link", { name: "NYC Ferry developer terms" }),
  ).toHaveAttribute("href", "https://www.ferry.nyc/developer-tools/");
  await page.getByRole("link", { name: "Back to arrivals" }).click();
  await expect(page).toHaveURL(/\/$/);
  await footer.getByRole("link", { name: "Send feedback" }).click();
  await expect(page).toHaveURL(/\/feedback$/);
  await expect(page.getByRole("heading", { name: "Send feedback" })).toBeVisible();
});

test("a failed send keeps the message, and Sent shows only once it is delivered", async ({ page }) => {
  const ids: string[] = [];
  let fail = true;
  await page.route("**/api/feedback", async (route) => {
    ids.push((route.request().postDataJSON() as { id: string }).id);
    await route.fulfill(
      fail ? { status: 502, json: { error: "That didn’t send. Try again in a minute." } } : { json: { ok: true } },
    );
  });
  await page.goto("/feedback");
  const message = page.getByLabel("What’s wrong, or what would help?");
  const send = page.getByRole("button", { name: "Send", exact: true });

  await send.click();
  await expect(page.getByRole("alert")).toHaveText("Write a message first.");
  await message.fill("The SIM1C never showed up");
  await page.getByLabel(/Your email/).fill("nope");
  await send.click();
  await expect(page.getByRole("alert")).toContainText("Check your email");
  expect(ids).toHaveLength(0);

  await page.getByLabel(/Your email/).fill("");
  await send.click();
  await expect(page.getByRole("alert")).toContainText("didn’t send");
  await expect(message).toHaveValue("The SIM1C never showed up");
  await expect(page.getByText("Sent. Thank you!")).toHaveCount(0);

  fail = false;
  await send.click();
  await expect(page.getByText("Sent. Thank you!")).toBeVisible();
  expect(ids).toHaveLength(2);
  expect(ids[1]).toBe(ids[0]);
});

test("inputs are 16px so iPhones don't zoom in", async ({ page }) => {
  await page.goto("/feedback");
  for (const name of ["message", "email"]) {
    await expect(page.locator(`.feedback-form [name=${name}]`)).toHaveCSS("font-size", "16px");
  }
});

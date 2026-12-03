import { expect, test } from "@playwright/test";

test("keyboard chooses a unique, single-line stop suggestion at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.context().setGeolocation({ latitude: 40.741, longitude: -73.9897 });
  await page.context().grantPermissions(["geolocation"]);
  await page.route("**/api/routes/nearby?*", (route) =>
    route.fulfill({ json: { placeLabel: "Flatiron District, New York County", results: [] } }),
  );
  await page.route("**/api/geocode?*", (route) => route.fulfill({ json: { results: [] } }));
  await page.route("**/api/geocode/stops?*", (route) =>
    route.fulfill({ json: { results: [
      { stopId: "203368", name: "COLLEGE OF STATEN ISLAND/VICTORY BLVD", lat: 40.608772, lon: -74.153263 },
      { stopId: "203369", name: "COLLEGE OF STATEN ISLAND/VICTORY BLVD", lat: 40.608531, lon: -74.153186 },
      { stopId: "3", name: "ANOTHER LONG CAMPUS STOP NAME FOR TESTING TEXT OVERFLOW/LOOP RD", lat: 40.6, lon: -74.15 },
    ] } }),
  );
  await page.route("**/api/trip/plan?*", (route) =>
    route.fulfill({ json: { options: [], limits: {} } }),
  );
  await page.goto("/plan");
  await expect(page.getByLabel("From", { exact: true })).toHaveValue("Flatiron");
  const to = page.getByLabel("To", { exact: true });
  const rows = page.getByRole("option");
  await to.fill("Colle");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toHaveText("College of Staten Island / Victory Blvd");
  await expect(rows.last()).toHaveCSS("white-space", "nowrap");
  await expect(rows.last()).toHaveCSS("text-overflow", "ellipsis");
  expect((await rows.last().boundingBox())!.height).toBeGreaterThanOrEqual(44);

  const selected = page.getByRole("option", { selected: true });
  await to.press("ArrowDown");
  await expect(selected).toHaveText("College of Staten Island / Victory Blvd");
  await to.press("ArrowDown");
  await expect(selected).toContainText("Another Long Campus Stop");
  await to.press("ArrowUp");
  await expect(selected).toHaveText("College of Staten Island / Victory Blvd");
  await to.press("Escape");
  await expect(rows).toHaveCount(0);
  await expect(to).toHaveValue("Colle");
  await to.fill("College");
  await expect(rows).toHaveCount(2);
  await to.press("ArrowDown");
  await to.press("ArrowDown");
  await to.press("Enter");
  await expect(to).toHaveValue(/Another Long Campus Stop/);
});

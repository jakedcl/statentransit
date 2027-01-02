import { expect, test } from "@playwright/test";

/** Sentry only runs on the live hostname, so serve the local build under it and catch the report. */
test("a crash sends one report without the rider's location", async ({ page, baseURL }) => {
  const reports: string[] = [];
  await page.route("https://simbus.app/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: {} });
    const response = await route.fetch({ url: `${baseURL}${url.pathname}${url.search}` });
    return route.fulfill({ response });
  });
  await page.route("https://*.ingest.us.sentry.io/**", (route) => {
    reports.push(route.request().postData() ?? "");
    return route.fulfill({ json: {} });
  });

  await page.goto("https://simbus.app/plan?e2e_throw=1&from=40.58123,-74.16234,My%20house");
  await expect(page.getByText("Something broke.")).toBeVisible();
  await expect.poll(() => reports.length).toBe(1);

  expect(reports[0]).toContain("E2E probe throw");
  expect(reports[0]).toContain('"url":"https://simbus.app/plan"');
  expect(reports[0]).toContain('"infer_ip":"never"');
  expect(reports[0]).not.toMatch(/40\.58|74\.16|house/);

  await page.evaluate(() => {
    setTimeout(() => {
      throw new Error("later failure");
    });
  });
  await expect.poll(() => reports.length).toBe(2);
  expect(reports[1]).toContain("later failure");
});

test("blocking the reporter download does not reload the page", async ({ page, baseURL }) => {
  let blocked = 0;
  let pageLoads = 0;
  await page.route("https://simbus.app/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: {} });
    if (url.pathname.includes("/error-client-")) {
      blocked++;
      return route.abort();
    }
    if (url.pathname === "/privacy") pageLoads++;
    const response = await route.fetch({ url: `${baseURL}${url.pathname}${url.search}` });
    return route.fulfill({ response });
  });

  await page.goto("https://simbus.app/privacy?e2e_throw=1");
  await expect(page.getByText("Something broke.")).toBeVisible();
  await expect.poll(() => blocked).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  expect(pageLoads).toBe(1);
});

import { expect, test } from "@playwright/test";

test("first plan stays under 100 ms with 4x CPU slowdown", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "CPU throttle uses Chromium CDP");
  const client = await page.context().newCDPSession(page);
  await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.goto("/?planSpeed=1");
  await expect
    .poll(
      async () =>
        page.evaluate(() => (window as Window & { __planSpeed?: unknown }).__planSpeed ?? null),
      { timeout: 20_000 },
    )
    .not.toBeNull();
  const speed = await page.evaluate(
    () =>
      (window as Window & { __planSpeed: { trips: number; planMs: number; loadMs: number } })
        .__planSpeed,
  );
  expect(speed.trips).toBeGreaterThan(0);
  expect(speed.planMs).toBeLessThan(100);
});

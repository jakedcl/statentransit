import { chromium } from "playwright";

const url = process.argv[2];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.addInitScript(() => {
  localStorage.setItem(
    "statentransit.userLocation",
    JSON.stringify({ lat: 40.6149, lon: -74.1345, at: new Date().toISOString() }),
  );
});
await page.goto(url, { waitUntil: "networkidle", timeout: 120_000 });
await page.getByRole("heading", { name: "Nearby stops" }).waitFor({ timeout: 90_000 });
await page.getByRole("button", { name: "Map layers" }).click();
await page.getByRole("group", { name: "Map layers" }).waitFor();
await page.getByRole("button", { name: "To Manhattan" }).click();
await page.waitForTimeout(1500);
const out = "/opt/cursor/artifacts/direction-filter-and-nearby.png";
await page.screenshot({ path: out });
console.log(out);
await browser.close();
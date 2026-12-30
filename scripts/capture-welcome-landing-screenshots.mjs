import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const outDir = "/opt/cursor/artifacts";
const base = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:4173";

const shots = [
  { name: "welcome-landing-375x812.png", width: 375, height: 812, fullPage: false },
  { name: "welcome-landing-375x812-full.png", width: 375, height: 812, fullPage: true },
  { name: "welcome-landing-430x932.png", width: 430, height: 932, fullPage: false },
  { name: "welcome-landing-1440x900.png", width: 1440, height: 900, fullPage: false },
];

await mkdir(outDir, { recursive: true });

const browser = await chromium.launch();
for (const { name, width, height, fullPage } of shots) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(`${base}/welcome`, { waitUntil: "networkidle" });
  await page.waitForSelector("html.welcome-doc");
  await page.waitForSelector(".welcome-app-preview img", { state: "visible" });
  await page.screenshot({ path: join(outDir, name), fullPage });
  await page.close();
}
await browser.close();
console.log(`Saved ${shots.length} screenshots to ${outDir}`);
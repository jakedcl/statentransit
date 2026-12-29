import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = "/opt/cursor/artifacts";
const base = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:4173";

const shots = [
  { name: "welcome-landing-375x812.png", width: 375, height: 812 },
  { name: "welcome-landing-430x932.png", width: 430, height: 932 },
  { name: "welcome-landing-1440x900.png", width: 1440, height: 900 },
];

await mkdir(outDir, { recursive: true });

const browser = await chromium.launch();
for (const { name, width, height } of shots) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(`${base}/welcome`, { waitUntil: "networkidle" });
  await page.waitForSelector("html.welcome-doc");
  await page.screenshot({ path: join(outDir, name), fullPage: true });
  await page.close();
}
await browser.close();
console.log(`Saved ${shots.length} screenshots to ${outDir}`);
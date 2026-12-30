/**
 * Regenerate PWA / touch icons from client/public/favicon.svg, the one source for the mark
 * (white Archivo Black "SIM" as outlines, so no font is needed to draw it).
 * Run: node scripts/render-brand-icons.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const PUBLIC = path.join(fileURLToPath(import.meta.url), "../../client/public");
const mark = readFileSync(path.join(PUBLIC, "favicon.svg"), "utf8");
const BLUE = "#1f5fbf";

// Full-bleed icons are square: iOS and Android cut their own corners.
// `scale` keeps the letters inside Android's maskable safe circle.
const icons = [
  { file: "icon-192.png", size: 192 },
  { file: "icon-512.png", size: 512 },
  { file: "icon-maskable-512.png", size: 512, bleed: true, scale: 0.86 },
  { file: "apple-touch-icon.png", size: 180, bleed: true, scale: 0.94 },
];

const browser = await chromium.launch();
for (const { file, size, bleed = false, scale = 1 } of icons) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<!DOCTYPE html><style>
    body { margin: 0; background: ${bleed ? BLUE : "transparent"}; }
    svg { display: block; width: ${size}px; height: ${size}px; transform: scale(${scale}); }
  </style>${mark}`);
  await page.screenshot({ path: path.join(PUBLIC, file), omitBackground: !bleed });
  await page.close();
  console.log("Wrote", file);
}
await browser.close();

/**
 * Regenerate PWA / touch icons from the SimBus Live coach mark.
 * Run: node scripts/render-brand-icons.mjs
 */
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import path from "node:path";
const ROOT = path.join(fileURLToPath(import.meta.url), "..", "..");
const PUBLIC = path.join(ROOT, "client/public");

const archivo = path.join(
  ROOT,
  "node_modules/@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff2",
);

const sizes = [
  { file: "icon-192.png", size: 192, maskable: false },
  { file: "icon-512.png", size: 512, maskable: false },
  { file: "icon-maskable-512.png", size: 512, maskable: true },
  { file: "apple-touch-icon.png", size: 180, maskable: false },
];

function iconHtml(size, maskable) {
  const pad = maskable ? Math.round(size * 0.12) : 0;
  const inner = size - pad * 2;
  const rx = Math.round(inner * 0.22);
  const border = Math.max(2, Math.round(size * 0.031));
  const stripeH = Math.round(size * 0.14);
  const beltH = Math.round(size * 0.094);
  const fontSize = Math.round(size * 0.28);
  const textY = Math.round(size * 0.56);

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8" /><style>
@font-face {
  font-family: "Archivo Black";
  font-weight: 400;
  font-style: normal;
  font-display: swap;
  src: url("file://${archivo}") format("woff2");
}
* { margin: 0; padding: 0; box-sizing: border-box; }
body {
  width: ${size}px;
  height: ${size}px;
  background: ${maskable ? "#ffffff" : "transparent"};
  display: grid;
  place-items: center;
}
.icon {
  width: ${inner}px;
  height: ${inner}px;
  border-radius: ${rx}px;
  background: #fff;
  border: ${border}px solid #1f5fbf;
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}
.icon text {
  font-family: "Archivo Black", sans-serif;
  font-size: ${fontSize}px;
  letter-spacing: -0.03em;
  fill: #1f5fbf;
}
.stripe {
  position: absolute;
  left: 0;
  right: 0;
  bottom: ${beltH}px;
  height: ${stripeH}px;
  background: #1f5fbf;
}
.belt {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: ${beltH}px;
  background: #17191c;
}
</style></head><body>
<div class="icon">
  <svg width="${inner}" height="${inner}" viewBox="0 0 ${inner} ${inner}" aria-hidden="true">
    <text x="50%" y="${textY}" text-anchor="middle">SIM</text>
  </svg>
  <div class="stripe"></div>
  <div class="belt"></div>
</div>
</body></html>`;
}

const browser = await chromium.launch();
for (const { file, size, maskable } of sizes) {
  const page = await browser.newPage({
    viewport: { width: size, height: size },
    deviceScaleFactor: 1,
  });
  await page.setContent(iconHtml(size, maskable), { waitUntil: "networkidle" });
  const out = path.join(PUBLIC, file);
  await page.screenshot({
    path: out,
    type: "png",
    fullPage: false,
    omitBackground: !maskable,
  });
  await page.close();
  console.log("Wrote", out);
}
await browser.close();
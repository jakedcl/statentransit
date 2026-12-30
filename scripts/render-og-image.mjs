/**
 * Regenerate client/public/og.png (1200×630) — SimBus Live coach brand.
 * Run: node scripts/render-og-image.mjs
 */
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.join(fileURLToPath(import.meta.url), "..", "..");
const OUT = path.join(ROOT, "client/public/og.png");

const inter700 = path.join(
  ROOT,
  "node_modules/@fontsource/inter/files/inter-latin-700-normal.woff2",
);
const inter400 = path.join(
  ROOT,
  "node_modules/@fontsource/inter/files/inter-latin-400-normal.woff2",
);
const archivo = path.join(
  ROOT,
  "node_modules/@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff2",
);
const barlow800 = path.join(
  ROOT,
  "node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-800-normal.woff2",
);

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
@font-face {
  font-family: Inter;
  font-weight: 700;
  font-style: normal;
  font-display: swap;
  src: url("file://${inter700}") format("woff2");
}
@font-face {
  font-family: Inter;
  font-weight: 400;
  font-style: normal;
  font-display: swap;
  src: url("file://${inter400}") format("woff2");
}
@font-face {
  font-family: "Archivo Black";
  font-weight: 400;
  font-style: normal;
  font-display: swap;
  src: url("file://${archivo}") format("woff2");
}
@font-face {
  font-family: "Barlow Condensed";
  font-weight: 800;
  font-style: normal;
  font-display: swap;
  src: url("file://${barlow800}") format("woff2");
}
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body {
  width: 1200px;
  height: 630px;
  overflow: hidden;
}
body {
  background: #f4f4f2;
  font-family: Inter, sans-serif;
  position: relative;
}
.brand-bar {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 120px;
  background: #fff;
}
.brand-bar::before {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: 6px;
  height: 9px;
  background: #1f5fbf;
}
.brand-bar::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 6px;
  background: #17191c;
}
.lockup {
  position: absolute;
  left: 96px;
  top: 36px;
  display: flex;
  align-items: center;
  gap: 16px;
}
.word {
  font-family: "Archivo Black", sans-serif;
  font-size: 52px;
  letter-spacing: -0.03em;
  color: #1f5fbf;
}
.live {
  font-family: "Barlow Condensed", sans-serif;
  font-weight: 800;
  font-size: 32px;
  letter-spacing: 0.06em;
  padding: 4px 14px 2px;
  border-radius: 4px;
  background: #1f5fbf;
  color: #fff;
}
.content {
  position: absolute;
  left: 96px;
  top: 160px;
  max-width: 1000px;
}
h1 {
  color: #16181c;
  font-weight: 700;
  font-size: 64px;
  line-height: 1.08;
  letter-spacing: -0.02em;
  margin-bottom: 20px;
}
p {
  color: #4d5966;
  font-weight: 400;
  font-size: 34px;
  line-height: 1.35;
  max-width: 920px;
}
.foot {
  position: absolute;
  left: 96px;
  bottom: 48px;
  font-size: 22px;
  color: #6b7380;
}
</style>
</head>
<body>
  <div class="brand-bar"></div>
  <div class="lockup">
    <span class="word">SIMBUS</span>
    <span class="live">Live</span>
  </div>
  <div class="content">
    <h1>Staten Island express buses</h1>
    <p>Live arrivals, nearby stops, and trip planning on a map.</p>
  </div>
  <p class="foot">Unofficial app. Not run by the MTA.</p>
</body>
</html>`;

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1200, height: 630 },
  deviceScaleFactor: 1,
});
await page.setContent(html, { waitUntil: "networkidle" });
await page.screenshot({ path: OUT, type: "png", fullPage: false });
await browser.close();
console.log("Wrote", OUT);
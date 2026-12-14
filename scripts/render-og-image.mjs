/**
 * Regenerate client/public/og.png (1200×630) using Inter from @fontsource.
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

/** MTA SIM legend stripe colors (route-palette groups, top to bottom). */
const STRIPE_COLORS = [
  "#1575C5",
  "#4DC6F4",
  "#99D420",
  "#F9A70D",
  "#EA72C0",
  "#ED1C24",
  "#8C2B99",
];

const stripesHtml = STRIPE_COLORS.map(
  (c) => `<div style="flex:1;background:${c}"></div>`,
).join("");

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
@font-face {
  font-family: Inter;
  font-weight: 700;
  font-style: normal;
  src: url("file://${inter700}") format("woff2");
}
@font-face {
  font-family: Inter;
  font-weight: 400;
  font-style: normal;
  src: url("file://${inter400}") format("woff2");
}
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body {
  width: 1200px;
  height: 630px;
  overflow: hidden;
}
body {
  background: #0039A6;
  font-family: Inter, sans-serif;
  position: relative;
}
.content {
  position: absolute;
  left: 96px;
  top: 0;
  bottom: 56px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  max-width: 1000px;
}
.pill {
  align-self: flex-start;
  margin-bottom: 32px;
  padding: 12px 28px;
  border-radius: 999px;
  background: #ffffff;
  color: #0039A6;
  font-weight: 700;
  font-size: 30px;
  letter-spacing: 0.06em;
  line-height: 1;
}
h1 {
  color: #ffffff;
  font-weight: 700;
  font-size: 72px;
  line-height: 1.05;
  letter-spacing: -0.02em;
  margin-bottom: 24px;
}
p {
  color: #d9e4f5;
  font-weight: 400;
  font-size: 34px;
  line-height: 1.35;
  max-width: 920px;
}
.stripes {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 56px;
  display: flex;
  flex-direction: column;
}
</style>
</head>
<body>
  <div class="content">
    <div class="pill">SIM</div>
    <h1>Staten Transit</h1>
    <p>Live Staten Island SIM express bus arrivals and map.</p>
  </div>
  <div class="stripes">${stripesHtml}</div>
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
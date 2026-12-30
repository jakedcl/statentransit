/**
 * Regenerate client/public/og.png (1200×630) to match the welcome hero.
 * Run after scripts/capture-welcome-app-preview.mjs: node scripts/render-og-image.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.join(fileURLToPath(import.meta.url), "../..");
const OUT = path.join(ROOT, "client/public/og.png");

// Inlined: a page made with setContent may not load file:// URLs.
const inline = (file, type) =>
  `data:${type};base64,${readFileSync(path.join(ROOT, file)).toString("base64")}`;
const font = (family, weight, file) => `@font-face {
  font-family: "${family}";
  font-weight: ${weight};
  src: url("${inline(`node_modules/@fontsource/${file}`, "font/woff2")}") format("woff2");
}`;
const preview = inline("client/public/welcome-app-preview.png", "image/png");

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
${font("Archivo Black", 400, "archivo-black/files/archivo-black-latin-400-normal.woff2")}
${font("Inter", 700, "inter/files/inter-latin-700-normal.woff2")}
${font("Inter", 400, "inter/files/inter-latin-400-normal.woff2")}
* { margin: 0; padding: 0; box-sizing: border-box; }
body {
  position: relative;
  width: 1200px;
  height: 630px;
  overflow: hidden;
  background: #1f5fbf;
  color: #fff;
  font-family: Inter;
}
.copy {
  position: absolute;
  left: 80px;
  top: 0;
  bottom: 0;
  width: 640px;
  display: flex;
  flex-direction: column;
  justify-content: center;
}
.lockup { display: flex; align-items: center; gap: 20px; line-height: 1; }
.word { font: 400 60px/1 "Archivo Black"; letter-spacing: -0.03em; }
.live {
  padding: 8px 14px;
  border-radius: 10px;
  background: #fff;
  color: #1f5fbf;
  font-size: 32px;
  font-weight: 700;
}
h1 { margin-top: 44px; font-size: 68px; line-height: 1.08; letter-spacing: -0.025em; }
p { margin-top: 24px; font-size: 30px; line-height: 1.35; }
.foot { margin-top: 44px; font-size: 22px; opacity: 0.85; }
.phone {
  position: absolute;
  right: 88px;
  top: 64px;
  width: 340px;
  border: 7px solid #17191c;
  border-radius: 40px;
  overflow: hidden;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.28);
}
.phone img { display: block; width: 100%; }
</style>
</head>
<body>
  <div class="copy">
    <div class="lockup"><span class="word">SIMBUS</span><span class="live">Live</span></div>
    <h1>Staten Island express buses</h1>
    <p>Live arrivals, nearby stops, and trip planning on a map.</p>
    <p class="foot">Unofficial app. Not run by the MTA.</p>
  </div>
  <div class="phone"><img src="${preview}" alt="" /></div>
</body>
</html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: OUT });
await browser.close();
console.log("Wrote", OUT);

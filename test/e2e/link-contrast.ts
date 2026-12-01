import { expect } from "@playwright/test";

function rgbTriplet(css: string): string | null {
  const m = css.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (!m) return null;
  return `${m[1]},${m[2]},${m[3]}`;
}

/** Fails when computed foreground and background RGB match (invisible text). */
export async function expectFgDiffersFromBg(
  page: import("@playwright/test").Page,
  selector: string,
) {
  const { color, backgroundColor } = await page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const cs = getComputedStyle(el);
      return { color: cs.color, backgroundColor: cs.backgroundColor };
    });
  const fg = rgbTriplet(color);
  const bg = rgbTriplet(backgroundColor);
  expect(fg, `color on ${selector}: ${color}`).not.toBeNull();
  expect(bg, `background on ${selector}: ${backgroundColor}`).not.toBeNull();
  expect(fg).not.toBe(bg);
}
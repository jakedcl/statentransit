import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");
const tokensCss = readFileSync(join(ROOT, "client/styles/tokens.css"), "utf8");

function parsePx(css: string, varName: string): number | null {
  const cap = new RegExp(`--${varName}:\\s*([\\d.]+)px`);
  const m = css.match(cap);
  return m ? Number(m[1]) : null;
}

describe("route pill tokens stay below arrival minutes", () => {
  it("bullet font cap ratio is strictly less than 1", () => {
    expect(tokensCss).toMatch(
      /--route-pill-bullet-font:\s*min\([^,]+,\s*calc\(var\(--route-pill-font-cap\)\s*\*\s*0\.68\)\)/,
    );
    const arrival = parsePx(tokensCss, "fs-num");
    expect(arrival).toBe(32);
    expect(Math.round(arrival! * 0.68)).toBeLessThan(arrival!);
  });

  it("bullet height cap ratio stays below arrival number line", () => {
    expect(tokensCss).toMatch(
      /--route-pill-bullet-h:\s*min\([^,]+,\s*calc\(var\(--route-pill-font-cap\)\s*\*\s*0\.875\)\)/,
    );
    const arrival = parsePx(tokensCss, "fs-num");
    expect(Math.round(arrival! * 0.875)).toBeLessThanOrEqual(arrival!);
  });
});
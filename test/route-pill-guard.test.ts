import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");
const CLIENT = join(ROOT, "client");

const SKIP = new Set([
  join(CLIENT, "components/ui/RoutePill.tsx"),
  join(CLIENT, "components/ui/RouteBadge.tsx"),
  join(CLIENT, "components/ui/RouteBadgeLink.tsx"),
  join(CLIENT, "styles/route-pill.css"),
]);

import { readdirSync, statSync } from "node:fs";

function listTsx(dir: string): string[] {
  const paths: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      paths.push(...listTsx(p));
    } else if (name.endsWith(".tsx")) {
      paths.push(p);
    }
  }
  return paths;
}

describe("route pill guard", () => {
  it("does not import the removed RouteBullet component", () => {
    const files = listTsx(CLIENT).filter((p) => !SKIP.has(p));
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      expect(src, file).not.toMatch(/from ["'].*RouteBullet["']/);
    }
  });

  it("does not hand-roll route pill markup outside RoutePill", () => {
    const files = listTsx(CLIENT).filter((p) => !SKIP.has(p));
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      expect(src, file).not.toMatch(/class=\{?[`'"].*route-bullet--express/);
      expect(src, file).not.toMatch(/class=\{?[`'"].*stop-also-routes__pill/);
      expect(src, file).not.toMatch(/--pill-color/);
    }
  });
});
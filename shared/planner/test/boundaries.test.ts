import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else out.push(path);
  }
  return out;
}

const files = walk(root);
const sources = files.filter((f) => f.endsWith(".ts"));

test("shared/planner production files import only from inside the folder", () => {
  const offenders: string[] = [];
  for (const file of sources) {
    const rel = relative(root, file);
    const text = readFileSync(file, "utf8");
    const imports = [...text.matchAll(/(?:from|import)\s+["']([^"']+)["']/g)].map((m) => m[1]);
    for (const spec of imports) {
      if (rel.startsWith("test/")) {
        if (spec === "vitest" || spec.startsWith("node:")) continue;
        if (spec.startsWith("./") || spec.startsWith("../")) {
          if (!spec.endsWith(".ts")) offenders.push(`${rel} imports ${spec} without a .ts suffix`);
          continue;
        }
        offenders.push(`${rel} imports ${spec}`);
        continue;
      }
      if (!(spec.startsWith("./") && spec.endsWith(".ts"))) offenders.push(`${rel} imports ${spec}`);
    }
  }
  expect(offenders).toEqual([]);
});

test("shared/planner stays within Safari 15 and the shared TypeScript limits", () => {
  const banned = [
    { re: /\.at\s*\(/, why: ".at()" },
    { re: /\.findLast\s*\(/, why: "findLast" },
    { re: /\.toSorted\s*\(/, why: "toSorted" },
    { re: /\benum\s+\w+/, why: "enum" },
    { re: /\bnamespace\s+\w+/, why: "namespace" },
    { re: /constructor\s*\(\s*(?:public|private|protected|readonly)\s+/, why: "parameter properties" },
  ];
  const offenders: string[] = [];
  for (const file of sources) {
    const rel = relative(root, file);
    if (rel.startsWith("test/")) continue;
    const text = readFileSync(file, "utf8");
    for (const rule of banned) {
      if (rule.re.test(text)) offenders.push(`${rel} uses ${rule.why}`);
    }
  }
  expect(offenders).toEqual([]);
});

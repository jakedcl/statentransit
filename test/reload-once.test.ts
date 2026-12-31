import { describe, expect, it } from "vitest";
import {
  consumeChunkReload,
  isChunkLoadError,
} from "../client/lib/reload-once.ts";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => {
      data[key] = value;
    },
  };
}

describe("consumeChunkReload", () => {
  it("allows one reload per version in the tab", () => {
    const storage = memoryStorage();
    expect(consumeChunkReload(storage, "/assets/index-aaa.js")).toBe(true);
    expect(consumeChunkReload(storage, "/assets/index-aaa.js")).toBe(false);
  });

  it("allows a later deploy to reload once more", () => {
    const storage = memoryStorage();
    expect(consumeChunkReload(storage, "/assets/index-aaa.js")).toBe(true);
    expect(consumeChunkReload(storage, "/assets/index-bbb.js")).toBe(true);
    expect(consumeChunkReload(storage, "/assets/index-bbb.js")).toBe(false);
  });
});

describe("isChunkLoadError", () => {
  it("recognizes a missing hashed chunk after a deploy", () => {
    expect(
      isChunkLoadError(new Error("Failed to fetch dynamically imported module: /assets/StopView-old.js")),
    ).toBe(true);
    expect(isChunkLoadError(new Error("network down"))).toBe(false);
  });
});

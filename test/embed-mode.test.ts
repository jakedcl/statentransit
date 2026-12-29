import { describe, expect, it } from "vitest";
import { isEmbedSearch } from "../client/lib/embed-mode";

describe("isEmbedSearch", () => {
  it("recognizes embed=1 and embed=true", () => {
    expect(isEmbedSearch("embed=1")).toBe(true);
    expect(isEmbedSearch("?embed=1")).toBe(true);
    expect(isEmbedSearch("embed=true")).toBe(true);
    expect(isEmbedSearch("foo=1&embed=1")).toBe(true);
  });

  it("rejects absent or off embed", () => {
    expect(isEmbedSearch("")).toBe(false);
    expect(isEmbedSearch("embed=0")).toBe(false);
    expect(isEmbedSearch("embed=2")).toBe(false);
  });
});
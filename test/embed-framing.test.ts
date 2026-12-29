import { describe, expect, it } from "vitest";
import { isSpaDocumentPath } from "../src/security/embed-framing";

describe("isSpaDocumentPath", () => {
  it("matches SPA routes only", () => {
    expect(isSpaDocumentPath("/")).toBe(true);
    expect(isSpaDocumentPath("/plan")).toBe(true);
    expect(isSpaDocumentPath("/api/health")).toBe(false);
    expect(isSpaDocumentPath("/styles.css")).toBe(false);
    expect(isSpaDocumentPath("/favicon.svg")).toBe(false);
  });
});
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CONTENT_SECURITY_POLICY,
  FRAME_ANCESTORS,
  SECURITY_HEADERS,
  applySecurityHeaders,
  cloudflareHeadersFile,
} from "../config/security-headers";

describe("security headers", () => {
  it("enforces frame-ancestors and keeps the rest of the CSP report-only", () => {
    expect(SECURITY_HEADERS["Content-Security-Policy"]).toBe(FRAME_ANCESTORS);
    expect(FRAME_ANCESTORS).toContain("https://jakedcl.com");
    expect(FRAME_ANCESTORS).toContain("https://www.jakedcl.com");
    expect(FRAME_ANCESTORS).toContain("https://*.vercel.app");
    expect(SECURITY_HEADERS["Content-Security-Policy-Report-Only"]).toBe(
      CONTENT_SECURITY_POLICY,
    );
    expect(CONTENT_SECURITY_POLICY).toContain("default-src 'self'");
    expect(CONTENT_SECURITY_POLICY).toContain(
      "script-src 'self' https://static.cloudflareinsights.com",
    );
    expect(CONTENT_SECURITY_POLICY).toContain("https://tiles.openfreemap.org");
    expect(CONTENT_SECURITY_POLICY).toContain("https://server.arcgisonline.com");
    expect(CONTENT_SECURITY_POLICY).not.toContain("frame-ancestors");
    expect(CONTENT_SECURITY_POLICY).not.toContain("no-transform");
  });

  it("sends the extra browser headers from the plan", () => {
    expect(SECURITY_HEADERS["X-Content-Type-Options"]).toBe("nosniff");
    expect(SECURITY_HEADERS["Referrer-Policy"]).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(SECURITY_HEADERS["Permissions-Policy"]).toBe(
      "geolocation=(self), camera=(), microphone=()",
    );
    expect(Object.keys(SECURITY_HEADERS).join(" ")).not.toMatch(/Cache-Control/i);
  });

  it("writes a Cloudflare _headers file that matches the constant", () => {
    const body = cloudflareHeadersFile();
    expect(body.startsWith("/*\n")).toBe(true);
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      expect(body).toContain(`  ${name}: ${value}\n`);
    }
    const dir = mkdtempSync(join(tmpdir(), "simbus-headers-"));
    try {
      const path = join(dir, "_headers");
      writeFileSync(path, body);
      expect(readFileSync(path, "utf8")).toBe(body);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("applies every header onto a Headers object", () => {
    const headers = new Headers({ "Cache-Control": "no-cache" });
    applySecurityHeaders(headers);
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      expect(headers.get(name)).toBe(value);
    }
    expect(headers.get("Cache-Control")).toBe("no-cache");
  });
});

import { SENTRY_INGEST_ORIGIN } from "./error-reporting.ts";

/**
 * Browser security headers. One definition generates Cloudflare `_headers`,
 * the Worker's HTML responses, and `vite preview`.
 *
 * `frame-ancestors` is enforced on its own: it has no effect in report-only
 * mode. The rest of the CSP stays report-only until a clean live check (W1b).
 */

/** Portfolio embeds: jakedcl.com, www, and Vercel preview hosts. */
export const FRAME_ANCESTORS =
  "frame-ancestors 'self' https://jakedcl.com https://www.jakedcl.com https://*.vercel.app";

const CSP_DIRECTIVES: ReadonlyArray<readonly [string, string]> = [
  ["default-src", "'self'"],
  ["script-src", "'self' https://static.cloudflareinsights.com"],
  ["style-src", "'self' 'unsafe-inline'"],
  ["img-src", "'self' data: blob: https://server.arcgisonline.com"],
  [
    "connect-src",
    `'self' https://tiles.openfreemap.org https://server.arcgisonline.com ${SENTRY_INGEST_ORIGIN}`,
  ],
  ["worker-src", "'self' blob:"],
  ["child-src", "'self' blob:"],
  ["font-src", "'self'"],
  ["base-uri", "'none'"],
  ["object-src", "'none'"],
  ["form-action", "'self'"],
];

/** Full policy without `frame-ancestors`, which is sent enforced separately. */
export const CONTENT_SECURITY_POLICY = CSP_DIRECTIVES.map(
  ([name, value]) => `${name} ${value}`,
).join("; ");

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "Content-Security-Policy": FRAME_ANCESTORS,
  "Content-Security-Policy-Report-Only": CONTENT_SECURITY_POLICY,
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "geolocation=(self), camera=(), microphone=()",
};

export function applySecurityHeaders(headers: Headers): void {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(name, value);
  }
}

/** Cloudflare `_headers` body: `/*` plus one indented `Name: value` line each. */
export function cloudflareHeadersFile(): string {
  const lines = ["/*"];
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    lines.push(`  ${name}: ${value}`);
  }
  return `${lines.join("\n")}\n`;
}

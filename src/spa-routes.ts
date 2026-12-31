/** App paths that intentionally serve the SPA shell (shared with the asset handler). */
const SPA_SUBPATH =
  /^\/(plan|feedback|privacy|about|map|casestudy|welcome)(\/|$)|^\/stop\/(?:\d+|sif(?::|%3A)(?:stgeorge|whitehall)|nycf(?::|%3A)\d+)$|^\/route\/[A-Za-z0-9]+$|^\/ferry\/[A-Za-z0-9._:-]+$/i;

export function isSpaAppPath(pathname: string): boolean {
  return pathname === "/" || SPA_SUBPATH.test(pathname);
}

/** True when the URL looks like a static file request (not an extension-less app route). */
export function isStaticAssetPath(pathname: string): boolean {
  if (pathname === "/") return false;
  const last = pathname.split("/").pop() ?? "";
  return last.includes(".") && !last.endsWith("/");
}

export const ROBOTS_TXT = `User-agent: *
Allow: /
Disallow: /api/
`;
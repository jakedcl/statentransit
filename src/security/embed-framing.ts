/** CSP `frame-ancestors` for portfolio embeds of the SPA shell. */
export const EMBED_FRAME_ANCESTORS =
  "frame-ancestors 'self' https://jakedcl.com https://www.jakedcl.com https://*.vercel.app";

export function isSpaDocumentPath(pathname: string): boolean {
  if (pathname.startsWith("/api/")) return false;
  if (/\.[a-z0-9]+$/i.test(pathname)) return false;
  return true;
}
/** Hostnames allowed to call browser-facing API routes (Origin / Referer / Host). */
export function isAllowedAppHost(host: string): boolean {
  const h = host.toLowerCase();
  if (h === "localhost" || h === "127.0.0.1") return true;
  if (h === "statentransit.dcldev.com") return true;
  if (h === "simbus.app" || h === "www.simbus.app") return true;
  if (h.endsWith(".workers.dev")) return true;
  return false;
}

/**
 * Browser-facing API guard. Same-origin fetches often omit Origin; allow those.
 * Preview and production hosts are checked on Origin, Referer, or Host.
 */
export function isAllowedBrowserRequest(request: Request): boolean {
  const origin = request.headers.get("Origin");
  if (origin) {
    try {
      return isAllowedAppHost(new URL(origin).hostname);
    } catch {
      return false;
    }
  }

  const referer = request.headers.get("Referer");
  if (referer) {
    try {
      return isAllowedAppHost(new URL(referer).hostname);
    } catch {
      return false;
    }
  }

  const host = request.headers.get("Host")?.split(":")[0];
  if (host && isAllowedAppHost(host)) return true;

  return true;
}
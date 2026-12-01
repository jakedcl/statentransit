/** Allow browser calls from this Worker and known previews only. */
export function isAllowedBrowserRequest(request: Request): boolean {
  const origin = request.headers.get("Origin");
  if (!origin) return true;
  try {
    const host = new URL(origin).hostname;
    if (host === "localhost" || host === "127.0.0.1") return true;
    if (host.endsWith(".workers.dev")) return true;
    if (host === "statentransit.dcldev.com") return true;
  } catch {
    return false;
  }
  return false;
}
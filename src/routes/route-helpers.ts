import type { CommuteDirection } from "../../config/favorites";

export function parseCommuteDirection(
  raw: string | undefined,
): CommuteDirection | undefined {
  if (raw === "to_city" || raw === "from_city") return raw;
  return undefined;
}

export function jsonResponse(
  body: unknown,
  extraHeaders?: Record<string, string>,
): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "public, max-age=25",
  });
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) headers.set(k, v);
  }
  return new Response(JSON.stringify(body), { headers });
}

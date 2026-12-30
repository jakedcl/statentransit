import type { CommuteDirection } from "../../config/favorites.ts";
import type { TravelDirectionFilter } from "../../config/travel-direction-filter.ts";

export function parseTravelDirectionFilter(
  raw: string | undefined,
): TravelDirectionFilter {
  if (raw === "to_manhattan" || raw === "to_staten_island" || raw === "all") {
    return raw;
  }
  if (raw === "both") return "all";
  return "all";
}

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

import { titleCaseMtaLabel } from "./mta-label";
import type { TripPlannerSuggestion } from "./trip-suggestions";

const TRAILING_PLACE_PARTS =
  /^(usa|u\.s\.a\.?|united states|new york|ny|n\.y\.?)$/i;

/** Strip state/country tails from geocoder labels; title-case the remainder. */
export function shortPlaceLabel(raw: string | null | undefined): string {
  if (!raw?.trim()) return "";
  const parts = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  while (parts.length > 1) {
    const tail = parts[parts.length - 1];
    if (TRAILING_PLACE_PARTS.test(tail)) parts.pop();
    else break;
  }
  if (parts.length === 1) return titleCaseMtaLabel(parts[0]);
  return parts.map((p) => titleCaseMtaLabel(p)).join(", ");
}

export function suggestionDisplayLabel(item: TripPlannerSuggestion): string {
  if (item.kind === "stop") return titleCaseMtaLabel(item.name);
  return shortPlaceLabel(item.label);
}
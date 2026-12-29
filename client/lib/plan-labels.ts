import { titleCaseMtaLabel } from "./mta-label";
import type { TripPlannerSuggestion } from "./trip-suggestions";

const TRAILING_PLACE_PARTS =
  /^(?:usa|u\.s\.a\.?|united states|new york|ny|n\.y\.?|new jersey|nj|connecticut|ct|\d{5}(?:-\d{4})?|.+ county)$/i;
const BOROUGH = /^(?:staten island|manhattan|brooklyn|queens|(?:the )?bronx)$/i;

/** Keep the place name and borough, or the first two useful address parts. */
export function shortPlaceLabel(raw: string | null | undefined): string {
  if (!raw?.trim()) return "";
  const parts = raw
    .split(",")
    .map((part) => part.trim().replace(/\s+\d{5}(?:-\d{4})?$/, ""))
    .filter(Boolean);
  while (parts.length > 1) {
    const tail = parts[parts.length - 1];
    if (TRAILING_PLACE_PARTS.test(tail)) parts.pop();
    else break;
  }
  const [name = "", ...details] = parts;
  let place = name.replace(/\b(?:saint\s+|st\.\s+)/gi, "St ");
  if (!/\bfinancial district$/i.test(place)) {
    place = place.replace(/\s+district$/i, "");
  }
  const area = details.find((part) => BOROUGH.test(part)) ?? details[0];
  return [place, area].filter(Boolean).map(titleCaseMtaLabel).join(", ");
}

export function locatedStartLabel(raw: string): string {
  const label = shortPlaceLabel(raw);
  const [place, area] = label.split(", ");
  return area && BOROUGH.test(area) ? place : label;
}

/** The line under a place's name: its street address, so two shops with one name can be told apart. */
export function suggestionDetail(item: TripPlannerSuggestion): string | null {
  return item.kind === "address" && item.address ? item.address : null;
}

export function suggestionDisplayLabel(item: TripPlannerSuggestion): string {
  if (item.kind === "stop") return titleCaseMtaLabel(item.name);
  // Already written the way the place writes it ("MoMA", "Macy's").
  if (item.source === "places") return item.label;
  return shortPlaceLabel(item.label);
}


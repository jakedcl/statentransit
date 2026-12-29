/**
 * Places riders search by name that the NYC address search only knows by house number
 * ("35 Union Square"). Places with a bus stop named after them (Staten Island Mall, Wall St) are
 * left out: the stop is the better answer. Coordinates are from OpenStreetMap.
 */
export type Landmark = { name: string; lat: number; lon: number; aliases?: string[] };

export const LANDMARKS: readonly Landmark[] = [
  { name: "Union Square, Manhattan", lat: 40.73607, lon: -73.99019 },
  { name: "Times Square, Manhattan", lat: 40.75701, lon: -73.98597 },
  { name: "Penn Station, Manhattan", lat: 40.75024, lon: -73.99281, aliases: ["Pennsylvania Station", "Madison Square Garden", "MSG"] },
  { name: "Grand Central, Manhattan", lat: 40.75269, lon: -73.97725, aliases: ["Grand Central Terminal", "Grand Central Station"] },
  { name: "World Trade Center, Manhattan", lat: 40.7119, lon: -74.01253, aliases: ["WTC", "One World Trade", "Oculus"] },
  { name: "Port Authority Bus Terminal, Manhattan", lat: 40.75686, lon: -73.99147 },
  { name: "Bryant Park, Manhattan", lat: 40.75375, lon: -73.98354 },
  { name: "Herald Square, Manhattan", lat: 40.7495, lon: -73.98799, aliases: ["Macy's"] },
  { name: "Columbus Circle, Manhattan", lat: 40.76807, lon: -73.98189 },
  { name: "Rockefeller Center, Manhattan", lat: 40.75926, lon: -73.97996 },
  { name: "Madison Square Park, Manhattan", lat: 40.7422, lon: -73.98797 },
  { name: "Washington Square Park, Manhattan", lat: 40.7309, lon: -73.9976, aliases: ["NYU"] },
  { name: "New York Stock Exchange, Manhattan", lat: 40.70707, lon: -74.01118, aliases: ["NYSE"] },
  { name: "Brookfield Place, Manhattan", lat: 40.71298, lon: -74.01508 },
  { name: "Hudson Yards, Manhattan", lat: 40.75591, lon: -74.00053 },
  { name: "St George Ferry Terminal, Staten Island", lat: 40.64243, lon: -74.07462, aliases: ["Staten Island Ferry", "Saint George Ferry", "St. George Ferry", "Ferry Terminal"] },
];

const MIN_QUERY = 3;
const MAX_MATCHES = 2;

/** Landmarks whose name (or a nickname) starts with what was typed. */
export function matchLandmarks(query: string): Landmark[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, " ");
  if (q.length < MIN_QUERY) return [];
  return LANDMARKS.filter((place) =>
    [place.name, ...(place.aliases ?? [])].some((name) => name.toLowerCase().startsWith(q)),
  ).slice(0, MAX_MATCHES);
}

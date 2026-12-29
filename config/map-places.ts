/**
 * What the map names, taken from what the buses say: every place on a SIM headsign, the last
 * stops there, and the "via" streets. test/map-places.test.ts checks it against the schedule.
 */
export type LabelAnchor = "center" | "left" | "right" | "top" | "bottom";
type LatLon = readonly [lat: number, lon: number];

export type MapDestination = {
  /** The headsign's place name, spelled out. */
  name: string;
  /** Where the name is written. */
  at: LatLon;
  anchor: LabelAnchor;
  /** Last stops of the buses signed for this place. */
  lastStops: readonly LatLon[];
};

export const STATEN_ISLAND_DESTINATIONS: readonly MapDestination[] = [
  { name: "Mariners Harbor", at: [40.6385, -74.168], anchor: "right", lastStops: [[40.6401, -74.16576]] },
  { name: "Port Richmond", at: [40.6355, -74.1298], anchor: "bottom", lastStops: [[40.6337, -74.12978]] },
  { name: "Sunnyside", at: [40.6185, -74.1035], anchor: "bottom", lastStops: [[40.6166, -74.10352]] },
  { name: "Rosebank", at: [40.6113, -74.0695], anchor: "left", lastStops: [[40.61131, -74.07184]] },
  { name: "Travis", at: [40.5885, -74.1988], anchor: "bottom", lastStops: [[40.58661, -74.19876]] },
  { name: "New Dorp", at: [40.5632, -74.108], anchor: "left", lastStops: [[40.56423, -74.11034]] },
  {
    name: "Eltingville",
    at: [40.5609, -74.1665],
    anchor: "left",
    // Transit Center, Richmond Av at Hylan Blvd, Hylan Blvd at Woods of Arden Rd.
    lastStops: [[40.56093, -74.17135], [40.53454, -74.15436], [40.53044, -74.15892]],
  },
  {
    name: "Annadale",
    at: [40.5255, -74.1735],
    anchor: "left",
    lastStops: [[40.52685, -74.17523], [40.55665, -74.17585]],
  },
  { name: "Arden Heights", at: [40.5455, -74.1985], anchor: "right", lastStops: [[40.54378, -74.19666]] },
  // SIM4C is signed Huguenot but ends on Woodrow Rd, at the Arden Heights stop.
  { name: "Huguenot", at: [40.535, -74.195], anchor: "center", lastStops: [] },
  { name: "Princes Bay", at: [40.5215, -74.1885], anchor: "top", lastStops: [[40.52312, -74.18865]] },
  {
    name: "Tottenville",
    at: [40.501, -74.249],
    anchor: "top",
    lastStops: [[40.50298, -74.25129], [40.5081, -74.23007]],
  },
];

/** Written over the Hudson, beside their part of Manhattan, so the lines stay clear. */
export const MANHATTAN_DESTINATIONS: readonly MapDestination[] = [
  {
    name: "Midtown",
    at: [40.7575, -74.007],
    anchor: "right",
    lastStops: [[40.76601, -73.97681], [40.76073, -73.96873], [40.76348, -73.9714]],
  },
  { name: "Greenwich Village", at: [40.7375, -74.013], anchor: "right", lastStops: [[40.73742, -73.99671]] },
  { name: "SoHo", at: [40.7255, -74.0145], anchor: "right", lastStops: [[40.7287, -74.00254]] },
  {
    name: "Downtown",
    at: [40.709, -74.0205],
    anchor: "right",
    lastStops: [[40.71668, -74.00642], [40.70388, -74.00943], [40.70938, -74.00173]],
  },
];

export const MAP_DESTINATIONS = [...STATEN_ISLAND_DESTINATIONS, ...MANHATTAN_DESTINATIONS];

/** Neighborhoods buses stop in on the way; quieter than the destinations. */
export const MAP_PASSING_PLACES: readonly { name: string; at: LatLon; anchor: LabelAnchor }[] = [
  { name: "Bulls Head", at: [40.6085, -74.166], anchor: "right" },
  { name: "Castleton Corners", at: [40.6145, -74.122], anchor: "top" },
  { name: "New Springville", at: [40.587, -74.161], anchor: "left" },
  { name: "Great Kills", at: [40.5515, -74.147], anchor: "center" },
  { name: "Grant City", at: [40.58, -74.106], anchor: "right" },
  { name: "Dongan Hills", at: [40.588, -74.097], anchor: "right" },
  { name: "South Beach", at: [40.587, -74.069], anchor: "left" },
  { name: "Rossville", at: [40.55, -74.212], anchor: "center" },
];

/** Headsign "via" streets: name on the map tiles → how the app writes it. */
export const MAP_VIA_STREETS: Readonly<Record<string, string>> = {
  "Hylan Boulevard": "Hylan Blvd",
  "Richmond Avenue": "Richmond Av",
  "Victory Boulevard": "Victory Blvd",
  "Father Capodanno Boulevard": "Father Capodanno Blvd",
  "Forest Avenue": "Forest Av",
  "Forest Hill Road": "Forest Hill Rd",
  "Watchogue Road": "Watchogue Rd",
  "Clove Road": "Clove Rd",
  "North Gannon Avenue": "North Gannon Av",
  "Narrows Road North": "Narrows Rd N",
  "Giffords Lane": "Giffords Ln",
  "Arthur Kill Road": "Arthur Kill Rd",
  "Woodrow Road": "Woodrow Rd",
  "Huguenot Avenue": "Huguenot Av",
  "Arden Avenue": "Arden Av",
  "Rossville Avenue": "Rossville Av",
  "Foster Road": "Foster Rd",
  "Bloomingdale Road": "Bloomingdale Rd",
  "Amboy Road": "Amboy Rd",
  "Church Street": "Church St",
  "Water Street": "Water St",
  "West Street": "West St",
  "6th Avenue": "6 Av",
  "Avenue of the Americas": "6 Av",
  "Madison Avenue": "Madison Av",
  "West 23rd Street": "23 St",
  "East 23rd Street": "23 St",
  "West 34th Street": "34 St",
  "East 34th Street": "34 St",
  "West 42nd Street": "42 St",
  "East 42nd Street": "42 St",
};

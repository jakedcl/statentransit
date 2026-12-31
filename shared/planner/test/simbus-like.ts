import type { RawNet } from "../types.ts";

/**
 * Tiny Staten Island / Manhattan network: one SIM-style bus, one ferry,
 * board-only and exit-only stops, and a loop that would leave the island.
 */
export const simbusLikeRaw: RawNet = {
  firstDate: "20261229",
  feeds: {
    bus: { through: "2027-01-02" },
    ferry: { through: "2027-01-02" },
    shuttle: { through: "2027-01-02" },
  },
  stops: {
    "200001": { name: "Eltingville", lat: 40.544, lon: -74.165, mode: "bus" },
    "200002": { name: "New Springville", lat: 40.59, lon: -74.16, mode: "bus" },
    "200003": { name: "St George", lat: 40.643, lon: -74.074, mode: "bus" },
    "200004": { name: "Midtown", lat: 40.758, lon: -73.985, mode: "bus" },
    "200005": { name: "Tottenville", lat: 40.512, lon: -74.242, mode: "bus" },
    "sif:1": { name: "St George Ferry", lat: 40.6437, lon: -74.0736, mode: "ferry" },
    "sif:2": { name: "Whitehall", lat: 40.701, lon: -74.013, mode: "ferry" },
    "200006": { name: "Loop Dock SI", lat: 40.64, lon: -74.08, mode: "bus" },
    "200007": { name: "Loop Dock NY", lat: 40.71, lon: -74.01, mode: "bus" },
  },
  routes: {
    SIM4: { mode: "bus", name: "Eltingville – Midtown", short: "SIM4", color: "#00a", text: "#fff" },
    SIM2: { mode: "bus", name: "Tottenville – Midtown", short: "SIM2", color: "#00a", text: "#fff" },
    SIF: { mode: "ferry", name: "Staten Island Ferry", short: "SIF", color: "#f80", text: "#000" },
    LOOP: { mode: "bus", name: "Out and back", short: "LOOP", color: "#333", text: "#fff" },
  },
  services: ["1111111"],
  patterns: [
    {
      route: "SIM4",
      dir: "city",
      sign: "Midtown",
      stops: ["200001", "200002", "200003", "200004"],
      profiles: [[0, 12, 25, 70]],
      trips: [
        [0, 400, 0, "sim4-a"],
        [0, 420, 0, "sim4-b"],
        [0, 440, 0, "sim4-c"],
      ],
      noExit: [0],
      noBoard: [3],
    },
    {
      route: "SIM2",
      dir: "city",
      sign: "Midtown",
      stops: ["200005", "200003", "200004"],
      profiles: [[0, 40, 90]],
      trips: [[0, 390, 0, "sim2-a"]],
      noExit: [0],
      noBoard: [2],
    },
    {
      route: "SIF",
      dir: "city",
      sign: "Whitehall",
      stops: ["sif:1", "sif:2"],
      profiles: [[0, 25]],
      trips: [
        [0, 430, 0, "sif-a"],
        [0, 460, 0, "sif-b"],
      ],
    },
    {
      route: "LOOP",
      dir: "city",
      sign: "Loop",
      stops: ["200006", "200007", "200006"],
      profiles: [[0, 30, 60]],
      trips: [[0, 410, 0, "loop-a"]],
    },
  ],
};

export const eltingville = { lat: 40.5442, lon: -74.1652 };
export const midtown = { lat: 40.7582, lon: -73.9852 };
export const tottenville = { lat: 40.5122, lon: -74.2422 };
export const stGeorge = { lat: 40.6435, lon: -74.0742 };
export const whitehall = { lat: 40.7012, lon: -74.0132 };
export const newSpringville = { lat: 40.5902, lon: -74.1602 };

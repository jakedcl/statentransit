import type { RawNet } from "../types.ts";

/** Tiny PATH / ferry / light-rail network ported from jctransit's engine tests. */
export const pathLikeRaw: RawNet = {
  firstDate: "20261229",
  feeds: {
    path: { through: "2027-01-01" },
    ferry: { through: "2027-01-01" },
    rail: { through: "2027-01-01" },
    bus: { through: "2027-01-01" },
  },
  stops: {
    "path-GRV": { name: "Grove Street", lat: 40.71966, lon: -74.04245, mode: "path" },
    "path-EXP": { name: "Exchange Place", lat: 40.71676, lon: -74.03238, mode: "path" },
    "path-WTC": { name: "World Trade Center", lat: 40.71271, lon: -74.01193, mode: "path" },
    "ferry-17": { name: "Paulus Hook", lat: 40.71384, lon: -74.03239, mode: "ferry" },
    "ferry-14": { name: "Midtown", lat: 40.7606, lon: -74.00386, mode: "ferry" },
    "rail-1": { name: "Danforth Av", lat: 40.69236, lon: -74.08726, mode: "rail" },
    "rail-2": { name: "Exchange Place", lat: 40.71601, lon: -74.03409, mode: "rail" },
  },
  routes: {
    RED: { mode: "path", name: "Newark – World Trade Center", short: "PATH", color: "#f00", text: "#fff" },
    F19: { mode: "ferry", name: "Paulus Hook – Midtown", short: "Ferry", color: "#00f", text: "#fff" },
    HBLR: { mode: "rail", name: "Light Rail", short: "HBLR", color: "#088", text: "#fff" },
  },
  // Service 0 runs every day; service 1 only on Dec 29.
  services: ["1111", "1"],
  patterns: [
    {
      route: "RED",
      dir: "ny",
      sign: "World Trade Center",
      stops: ["path-GRV", "path-EXP", "path-WTC"],
      profiles: [[0, 3, 7]],
      trips: [
        [0, 1000, 0],
        [0, 1010, 0],
        [0, 1020, 0],
        [1, 1450, 0],
      ],
    },
    {
      route: "F19",
      dir: "ny",
      sign: "Midtown",
      stops: ["ferry-17", "ferry-14"],
      profiles: [[0, 20]],
      trips: [
        [0, 990, 0, "a"],
        [0, 1030, 0, "b"],
      ],
    },
    {
      route: "HBLR",
      dir: "local",
      sign: "Hoboken",
      stops: ["rail-1", "rail-2"],
      profiles: [[0, 12]],
      trips: [[0, 995, 0]],
    },
  ],
};

export const grove = { lat: 40.7197, lon: -74.0425 };
export const wtc = { lat: 40.7127, lon: -74.0119 };
export const paulusHook = { lat: 40.7138, lon: -74.0324 };
export const danforth = { lat: 40.6924, lon: -74.0873 };

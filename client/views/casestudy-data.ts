/** Numbers and labels for /casestudy (from Dec 2026 research notes only). */

export const SI_HOUR_EXTRAS = [
  { hour: "11 AM", min: 0.83 },
  { hour: "12 PM", min: 0.72 },
  { hour: "1 PM", min: 3.03 },
  { hour: "2 PM", min: 4.6 },
  { hour: "3 PM", min: 5.1 },
  { hour: "4 PM", min: 5.57 },
  { hour: "5 PM", min: 2.9 },
  { hour: "6 PM", min: 0.07 },
  { hour: "7 PM", min: -0.36 },
  { hour: "8 PM", min: 1.02 },
  { hour: "9 PM", min: 0.89 },
] as const;

export const SI_ROUTE_EXTRAS = [
  { route: "SIM34", trips: 20, min: 8.3 },
  { route: "SIM3", trips: 15, min: 6.8 },
  { route: "SIM30", trips: 15, min: 5.3 },
  { route: "SIM4", trips: 21, min: 4.1 },
  { route: "SIM2", trips: 23, min: 3.9 },
  { route: "SIM8", trips: 33, min: 3.4 },
  { route: "SIM1", trips: 41, min: 2.8 },
  { route: "SIM10", trips: 35, min: 2.4 },
  { route: "SIM1C", trips: 65, min: 0.5 },
  { route: "SIM7", trips: 20, min: 0.1 },
] as const;

export const SKETCH_DIRECTION_ROWS = [
  {
    direction: "Toward Staten Island (dir 1)",
    short: "To Staten Island",
    trips: "1,680",
    medianExtra: "+1.70 min",
    slowOver3: "41.0%",
    laterStopLateness: "8.31 min",
    lateOver5: "62.4%",
  },
  {
    direction: "Toward Manhattan (dir 0)",
    short: "To Manhattan",
    trips: "1,742",
    medianExtra: "−0.64 min",
    slowOver3: "21.2%",
    laterStopLateness: "−0.31 min",
    lateOver5: "22.4%",
  },
] as const;

export const HOLIDAY_RELATIVE = [
  { day: "Day after Thanksgiving", rel: 0.797, excessDelta: -12.4 },
  { day: "Presidents Day", rel: 0.837, excessDelta: -8.9 },
  { day: "MLK Day", rel: 0.846, excessDelta: -10.4 },
  { day: "New Year's Eve", rel: 0.847, excessDelta: -8.7 },
  { day: "Christmas Eve", rel: 0.849, excessDelta: -9.1 },
  { day: "July 4", rel: 0.857, excessDelta: -10.7 },
  { day: "Dec 26", rel: 0.873, excessDelta: -8.5 },
  { day: "Juneteenth", rel: 0.875, excessDelta: -5.4 },
  { day: "Labor Day", rel: 0.881, excessDelta: -10.1 },
  { day: "Christmas", rel: 0.89, excessDelta: -9.2 },
  { day: "Thanksgiving", rel: 0.894, excessDelta: -4.7 },
  { day: "New Year's Day", rel: 0.897, excessDelta: -8.3 },
  { day: "Memorial Day", rel: 0.927, excessDelta: -6.3 },
  { day: "Wed before Thanksgiving", rel: 0.949, excessDelta: -3.8 },
  { day: "Halloween", rel: 0.994, excessDelta: 1.0 },
] as const;

export type ModelMethodRow = {
  label: string;
  mae: number;
  within5: number;
  best?: boolean;
};

export const MODEL_METHODS: ModelMethodRow[] = [
  { label: "Timetable", mae: 10.05, within5: 27.0 },
  { label: "Non-holiday median", mae: 9.39, within5: 28.7 },
  { label: "Holiday-aware median", mae: 6.88, within5: 38.8 },
  { label: "LightGBM (no holiday flag)", mae: 8.35, within5: 31.2 },
  { label: "LightGBM (holiday flag)", mae: 4.84, within5: 51.4, best: true },
];

export type PeakHourRow = {
  label: string;
  sched: number;
  hist: number;
  worse?: boolean;
};

export const ETA_PEAK_HOURS: PeakHourRow[] = [
  { label: "3 PM MAE", sched: 4.92, hist: 3.41 },
  { label: "4 PM MAE", sched: 5.67, hist: 2.83 },
  { label: "5 PM MAE", sched: 3.95, hist: 3.02 },
  { label: "7 AM MAE", sched: 3.03, hist: 3.5, worse: true },
  { label: "8 AM MAE", sched: 3.65, hist: 4.12, worse: true },
];

export const SNOW_DAYS = [
  { value: "1.173", label: "Jan 25, 2026 storm", sub: "10.4 min median stop lateness" },
  { value: "1.281", label: "Jan 29, 2026", sub: "relative trip time" },
  { value: "1.15–1.28", label: "Jan 27–30, 2026", sub: "relative trip time range" },
] as const;
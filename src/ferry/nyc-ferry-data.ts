import raw from "../data/agencies/nyc-ferry-schedule.json";
import type { NycFerryScheduleBundle } from "./nyc-ferry-schedule";

export const nycferrySchedule = raw as unknown as NycFerryScheduleBundle;

import raw from "../data/agencies/path-schedule.json";
import {
  pathEngineBundle,
  type PathScheduleBundle,
} from "./path-schedule";

export const pathSchedule = raw as unknown as PathScheduleBundle;
/** Expanded once per isolate so departure requests stay on the shared engine. */
export const pathEngine = pathEngineBundle(pathSchedule);

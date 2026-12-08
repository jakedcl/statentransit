import raw from "../data/gtfs-timetable.json";
import type { Timetable } from "./timetable";

export const gtfsTimetable = raw as unknown as Timetable;

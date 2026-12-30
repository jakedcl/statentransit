import raw from "../data/agencies/nyc-dot-siferry-schedule.json";
import type { SiferryScheduleBundle } from "./siferry-schedule";

export const siferrySchedule = raw as unknown as SiferryScheduleBundle;

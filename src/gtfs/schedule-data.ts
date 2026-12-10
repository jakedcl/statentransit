import raw from "../data/gtfs-schedule.json";

export type GtfsCalendar = {
  monday: boolean;
  tuesday: boolean;
  wednesday: boolean;
  thursday: boolean;
  friday: boolean;
  saturday: boolean;
  sunday: boolean;
  startDate: string;
  endDate: string;
};

export type RouteWindow = {
  serviceId: string;
  directionId: number;
  firstDeparture: string;
  lastDeparture: string;
};

export type GtfsScheduleBundle = {
  builtAt: string;
  sourceUrl: string;
  calendars: Record<string, GtfsCalendar>;
  calendarDates: Array<{
    date: string;
    serviceId: string;
    exceptionType: 1 | 2;
  }>;
  routes: Record<
    string,
    { routeId: string; windows: RouteWindow[] }
  >;
  stopDepartures?: Record<
    string,
    Array<{
      routeShortName: string;
      serviceId: string;
      directionId: number;
      firstDeparture: string;
      lastDeparture: string;
    }>
  >;
  stops?: Record<string, GeoStop>;
  routeDirectionStops?: Record<string, Record<string, string[]>>;
  /** Stop IDs where pickup is allowed for each route and GTFS direction. */
  routeDirectionBoardStops?: Record<string, Record<string, string[]>>;
  /** Stop IDs where drop-off is allowed for each route and GTFS direction. */
  routeDirectionAlightStops?: Record<string, Record<string, string[]>>;
  routeDirectionPatterns?: Record<
    string,
    Record<string, Array<{ patternId: string; stopIds: string[] }>>
  >;
};

export type GeoStop = {
  name: string;
  lat: number;
  lon: number;
};

export const gtfsSchedule = raw as GtfsScheduleBundle;
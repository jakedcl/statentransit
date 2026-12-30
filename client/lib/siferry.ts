/** SI Ferry aliases over the shared ferry schedule client. */
export {
  FERRY_FETCH_LIMIT as SIFERRY_FETCH_LIMIT,
  fetchFerryDepartures as fetchSiferryDepartures,
  fetchSiferrySailings,
  ferryMinutesAway as siferryMinutesAway,
  resetFerryScheduleCache as resetSiferryCache,
  upcomingFerryDepartures as upcomingSiferryDepartures,
  type FerryDeparture as SiferryDeparture,
  type FerryDeparturesPayload as SiferryDeparturesPayload,
} from "./ferry-schedule";

/**
 * Staten Island express (SIM) service corridor: Staten Island, Manhattan pickup
 * corridors, and the routes between. Shared by Nearby, the map, trip planner, and geocode.
 */
export {
  NYC_SERVICE_BOUNDS as SIM_SERVICE_BOUNDS,
  isInNycServiceArea as isInSimServiceArea,
} from "./nyc-area.ts";
/**
 * Per stop + route + GTFS direction pickup/drop-off from GTFS stop_times.
 * A combo is boardable if any trip allows pickup (pickup_type !== "1").
 */

export function comboServiceKey(stopId, routeShortName, directionId) {
  return `${stopId}:${routeShortName}:${directionId}`;
}

/**
 * @param {Array<Record<string,string>>} stopTimes
 * @param {Set<string>} tripIds
 * @param {Map<string,{routeShortName:string,directionId:number}>} tripMeta
 * @param {(stopId:string)=>string} normStopCode
 */
export function buildComboServiceFlags(stopTimes, tripIds, tripMeta, normStopCode) {
  const pickupByCombo = new Map();
  const dropoffByCombo = new Map();
  for (const row of stopTimes) {
    if (!tripIds.has(row.trip_id)) continue;
    const meta = tripMeta.get(row.trip_id);
    if (!meta) continue;
    const code = normStopCode(row.stop_id);
    const key = comboServiceKey(code, meta.routeShortName, meta.directionId);
    if (row.pickup_type !== "1") pickupByCombo.set(key, true);
    else if (pickupByCombo.get(key) !== true) pickupByCombo.set(key, false);
    if (row.drop_off_type !== "1") dropoffByCombo.set(key, true);
    else if (dropoffByCombo.get(key) !== true) dropoffByCombo.set(key, false);
  }
  return { pickupByCombo, dropoffByCombo };
}

export function comboAllowsPickup(pickupByCombo, stopId, routeShortName, directionId) {
  return pickupByCombo.get(comboServiceKey(stopId, routeShortName, directionId)) === true;
}

export function comboAllowsDropoff(dropoffByCombo, stopId, routeShortName, directionId) {
  return dropoffByCombo.get(comboServiceKey(stopId, routeShortName, directionId)) === true;
}

export function filterStopsForPickup(pickupByCombo, stopIds, routeShortName, directionId) {
  return stopIds.filter((id) => comboAllowsPickup(pickupByCombo, id, routeShortName, directionId));
}

export function filterStopsForDropoff(dropoffByCombo, stopIds, routeShortName, directionId) {
  return stopIds.filter((id) =>
    comboAllowsDropoff(dropoffByCombo, id, routeShortName, directionId),
  );
}

/**
 * Express buses heading to Staten Island only drop off once they reach the island, but the
 * MTA feed marks the odd stop as boardable (SIM33C at North Gannon Av/Bradley Av). Remove
 * Staten Island stops from the boarding list of every direction that ends on the island.
 * @param {string[]} boardStopIds
 * @param {Array<{stopIds:string[]}>} patterns Trip patterns for this route + direction.
 * @param {(stopId:string)=>boolean} isIslandStop
 */
export function dropHomeboundIslandPickups(boardStopIds, patterns, isIslandStop) {
  let longest = [];
  for (const p of patterns) {
    if (p.stopIds.length > longest.length) longest = p.stopIds;
  }
  if (!longest.length || !isIslandStop(longest.at(-1))) return boardStopIds;
  return boardStopIds.filter((id) => !isIslandStop(id));
}

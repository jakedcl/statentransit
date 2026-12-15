import { vehicleKey } from "../shell/scene";
import type { CompactNetworkVehicle } from "./types";

export type BusMarkerZOrderInput = {
  selectedBusId: string | null;
  isIdle: (route: string) => boolean;
  isFavoriteRoute: (route: string) => boolean;
};

/** Highest bus marker z-index (selected band + large feed index). User dot sits above this. */
export const BUS_MARKER_Z_INDEX_MAX = 4 * 1_000_000 + 99_999;

/** MapLibre marker z-index for the live GPS / saved custom location pins. */
export const USER_LOCATION_MARKER_Z_INDEX = BUS_MARKER_Z_INDEX_MAX + 1;

/** Higher z-index draws on top. Feed index breaks ties (later poll rows above). */
export function busMarkerZIndex(
  vehicle: CompactNetworkVehicle,
  input: BusMarkerZOrderInput,
  feedIndex: number,
): number {
  const id = vehicleKey(vehicle);
  let band = 2;
  if (input.isIdle(vehicle.route)) band = 1;
  if (!input.isIdle(vehicle.route) && input.isFavoriteRoute(vehicle.route)) band = 3;
  if (input.selectedBusId === id) band = 4;
  return band * 1_000_000 + feedIndex;
}

export function sortBusesByMarkerZIndex(
  vehicles: readonly CompactNetworkVehicle[],
  input: BusMarkerZOrderInput,
): CompactNetworkVehicle[] {
  return [...vehicles]
    .map((v, feedIndex) => ({ v, feedIndex }))
    .sort((a, b) => busMarkerZIndex(a.v, input, a.feedIndex) - busMarkerZIndex(b.v, input, b.feedIndex))
    .map(({ v }) => v);
}
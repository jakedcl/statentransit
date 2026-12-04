import { routeMapColor } from "@config/route-palette";
import { buildNetworkBusMarkerHtml } from "./bus-marker-html";

const BUS_MARKER_PX = 32;
const BUS_MARKER_ANCHOR = BUS_MARKER_PX / 2;

/** Leaflet `motion.divIcon` for a live vehicle with suffix route label in a circle. */
export function leafletBusDivIcon(
  L: typeof import("leaflet"),
  options: {
    routeShort: string;
    bearing?: number | null;
    selected?: boolean;
  },
) {
  return L.divIcon({
    className: "bus-marker",
    html: buildNetworkBusMarkerHtml({
      routeShort: options.routeShort,
      color: routeMapColor(options.routeShort),
      bearing: options.bearing ?? null,
      selected: options.selected,
    }),
    iconSize: [BUS_MARKER_PX, BUS_MARKER_PX],
    iconAnchor: [BUS_MARKER_ANCHOR, BUS_MARKER_ANCHOR],
  });
}
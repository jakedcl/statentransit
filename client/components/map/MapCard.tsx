import type { CompactNetworkVehicle } from "../../lib/types";
import { RouteBadge } from "../ui/RouteBadge";
import { IconButton } from "../ui/IconButton";
import { IconX } from "../ui/Icons";
import { MapMergedStopCard } from "./MapMergedStopCard";

export type MapSelection =
  | { kind: "stop"; name: string; stopIds: string[]; key: string }
  | { kind: "bus"; vehicle: CompactNetworkVehicle };

export function MapCard({
  selection,
  selectedRoute,
  onRouteSelect,
  onClose,
}: {
  selection: MapSelection;
  selectedRoute: string | null;
  onRouteSelect: (route: string) => void;
  onClose: () => void;
}) {
  if (selection.kind === "stop") {
    return (
      <MapMergedStopCard
        name={selection.name}
        stopIds={selection.stopIds}
        onClose={onClose}
      />
    );
  }

  const v = selection.vehicle;
  const title = v.direction ? `${v.route} · ${v.direction}` : v.route;

  return (
    <aside
      class="map-card"
      aria-label={`Bus ${v.route}`}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <header class="map-card__head">
        <div class="map-card__bus-title">
          <button
            type="button"
            class="map-card__route-toggle"
            aria-pressed={selectedRoute === v.route}
            aria-label={`Highlight ${v.route} on the map`}
            onClick={() => onRouteSelect(v.route)}
          >
            <RouteBadge route={v.route} />
          </button>
          <h2 class="map-card__title">{title}</h2>
        </div>
        <IconButton label="Close selection" onClick={onClose}>
          <IconX />
        </IconButton>
      </header>
      {v.occupancy ? (
        <p class="map-card__meta">Crowding: {v.occupancy}</p>
      ) : (
        <p class="map-card__meta">Live bus position</p>
      )}
      <a class="map-card__link" href={`/route/${encodeURIComponent(v.route)}`}>
        Route arrivals
      </a>
    </aside>
  );
}

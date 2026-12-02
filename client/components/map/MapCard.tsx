import type { StopFavorite } from "@config/favorites";
import type { CompactNetworkVehicle } from "../../lib/types";
import { StopCard } from "../StopCard";
import { RouteBadge } from "../ui/RouteBadge";
import { IconButton } from "../ui/IconButton";
import { IconX } from "../ui/Icons";

export type MapSelection =
  | { kind: "stop"; id: string; name: string }
  | { kind: "bus"; vehicle: CompactNetworkVehicle };

export function MapCard({
  selection,
  onClose,
}: {
  selection: MapSelection;
  onClose: () => void;
}) {
  if (selection.kind === "stop") {
    const favorite: StopFavorite = {
      stopId: selection.id,
      label: selection.name,
      subtitle: "Live arrivals",
    };
    return (
      <aside class="map-card" aria-label={`Arrivals at ${selection.name}`}>
        <header class="map-card__head">
          <h2 class="map-card__title">{selection.name}</h2>
          <IconButton label="Close selection" onClick={onClose}>
            <IconX />
          </IconButton>
        </header>
        <StopCard favorite={favorite} embedded />
      </aside>
    );
  }

  const v = selection.vehicle;
  const title = v.direction ? `${v.route} · ${v.direction}` : v.route;

  return (
    <aside class="map-card" aria-label={`Bus ${v.route}`}>
      <header class="map-card__head">
        <div class="map-card__bus-title">
          <RouteBadge route={v.route} />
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

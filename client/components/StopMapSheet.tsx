import type { StopFavorite } from "@config/favorites";
import { StopCard } from "./StopCard";

export function StopMapSheet({
  stopId,
  stopName,
  onClose,
}: {
  stopId: string;
  stopName: string;
  onClose: () => void;
}) {
  const favorite: StopFavorite = {
    stopId,
    label: stopName,
    subtitle: "Live arrivals",
  };

  return (
    <div class="map-stop-sheet" role="dialog" aria-label={`Arrivals at ${stopName}`}>
      <button
        type="button"
        class="map-stop-sheet-backdrop"
        aria-label="Close arrivals"
        onClick={onClose}
      />
      <div class="map-stop-sheet-panel">
        <header class="map-stop-sheet-header">
          <h2 class="map-stop-sheet-title">{stopName}</h2>
          <button type="button" class="btn-icon" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>
        <StopCard favorite={favorite} embedded />
      </div>
    </div>
  );
}
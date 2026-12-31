import { useCallback } from "preact/hooks";
import { MapControlButton } from "../components/ui/MapControlButton";
import { LAYERS_PANEL_ID, LAYERS_TOGGLE_ID } from "../views/LayersPanel";
import { useSheet } from "./BottomSheet";
import { useScene } from "./scene";
import { IconLayers } from "./shell-icons";

/** Single definition for the map layers control (map column or home sheet chrome). */
export function LayersToggleButton({
  id = LAYERS_TOGGLE_ID,
}: {
  id?: string;
}) {
  const { layersOpen, setLayersOpen, lineFilter } = useScene();
  const { snap, setSnap } = useSheet();

  const toggleLayers = useCallback(() => {
    if (!layersOpen && snap === "full") setSnap("half");
    setLayersOpen(!layersOpen);
  }, [layersOpen, setLayersOpen, snap, setSnap]);

  return (
    <MapControlButton
      label="Highlight lines"
      class={layersOpen ? "map-controls__btn--active" : undefined}
      expanded={layersOpen}
      controls={LAYERS_PANEL_ID}
      id={id}
      onClick={toggleLayers}
    >
      <IconLayers />
      {lineFilter.length > 0 ? (
        <span class="map-controls__badge" data-testid="line-filter-badge" aria-hidden="true">
          {lineFilter.length}
        </span>
      ) : null}
    </MapControlButton>
  );
}
import { useScene } from "../shell/scene";
import { LAYERS_TOGGLE_ID } from "./LayersPanel";

/** Tap outside the layers card closes the panel (sheet stays put). */
export function LayersPanelBackdrop() {
  const { layersOpen, setLayersOpen } = useScene();
  if (!layersOpen) return null;
  return (
    <button
      type="button"
      class="layers-panel-backdrop"
      aria-label="Close map layers"
      onClick={() => {
        setLayersOpen(false);
        document.getElementById(LAYERS_TOGGLE_ID)?.focus();
      }}
    />
  );
}
import { useScene } from "../shell/scene";
import { useLingering } from "../lib/motion";
import { LAYERS_TOGGLE_ID } from "./LayersPanel";

/** Tap outside the layers card closes the panel (sheet stays put). */
export function LayersPanelBackdrop() {
  const { layersOpen, setLayersOpen } = useScene();
  const backdrop = useLingering(layersOpen || null);
  if (!backdrop.shown) return null;
  return (
    <button
      type="button"
      class="layers-panel-backdrop"
      aria-label="Close map layers"
      data-closing={backdrop.closing ? "" : undefined}
      inert={backdrop.closing}
      onClick={() => {
        setLayersOpen(false);
        document.getElementById(LAYERS_TOGGLE_ID)?.focus();
      }}
    />
  );
}
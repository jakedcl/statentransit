import { useCallback, useEffect, useState } from "preact/hooks";
import type { Map as MlMap } from "maplibre-gl";
import { MapControlButton } from "../components/ui/MapControlButton";
import { IconStar } from "../components/ui/Icons";
import { persistShowFavoritesOnly } from "@config/map-layer-prefs";
import { mapNeedsCompassControl } from "../lib/map-controls-state";
import {
  LAYERS_PANEL_ID,
  LAYERS_TOGGLE_ID,
} from "../views/LayersPanel";
import { useSheet } from "./BottomSheet";
import { LocateDock } from "./LocateDock";
import { useScene } from "./scene";
import { IconCompass, IconLayers, IconMinus, IconPlus } from "./shell-icons";

function useNetworkMap(): MlMap | null {
  const [map, setMap] = useState<MlMap | null>(null);

  useEffect(() => {
    let interval = 0;

    const tryAttach = () => {
      const host = document.querySelector(".network-map-host") as
        | (HTMLElement & { __maplibreMap?: MlMap })
        | null;
      const m = host?.__maplibreMap;
      if (!m) return false;
      setMap(m);
      return true;
    };

    if (!tryAttach()) {
      interval = window.setInterval(() => {
        if (tryAttach()) window.clearInterval(interval);
      }, 120);
    }

    return () => {
      window.clearInterval(interval);
    };
  }, []);

  return map;
}

function MapControlColumn() {
  const { layersOpen, setLayersOpen, lineFilter, showFavoritesOnly, setScene } = useScene();
  const { snap, setSnap } = useSheet();
  const map = useNetworkMap();
  const [bearing, setBearing] = useState(0);
  const [pitch, setPitch] = useState(0);

  useEffect(() => {
    if (!map) return;
    const sync = () => {
      setBearing(map.getBearing());
      setPitch(map.getPitch());
    };
    sync();
    map.on("rotate", sync);
    map.on("pitch", sync);
    map.on("moveend", sync);
    return () => {
      map.off("rotate", sync);
      map.off("pitch", sync);
      map.off("moveend", sync);
    };
  }, [map]);

  const toggleLayers = useCallback(() => {
    if (!layersOpen && snap === "full") setSnap("half");
    setLayersOpen(!layersOpen);
  }, [layersOpen, setLayersOpen, snap, setSnap]);

  const toggleFavoritesMode = useCallback(() => {
    const next = !showFavoritesOnly;
    persistShowFavoritesOnly(next);
    setScene({ showFavoritesOnly: next });
  }, [showFavoritesOnly, setScene]);

  const zoomIn = useCallback(() => {
    map?.zoomIn({ duration: 200 });
  }, [map]);

  const zoomOut = useCallback(() => {
    map?.zoomOut({ duration: 200 });
  }, [map]);

  const resetNorth = useCallback(() => {
    if (!map) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    map.easeTo({
      bearing: 0,
      pitch: 0,
      duration: reduceMotion ? 0 : 300,
    });
  }, [map]);

  const showCompass = mapNeedsCompassControl(bearing, pitch);

  return (
    <nav class="map-controls" data-map-controls aria-label="Map controls">
      <MapControlButton
        label="Map layers"
        class={layersOpen ? "map-controls__btn--active" : undefined}
        expanded={layersOpen}
        controls={LAYERS_PANEL_ID}
        id={LAYERS_TOGGLE_ID}
        onClick={toggleLayers}
      >
        <IconLayers />
        {lineFilter.length > 0 ? (
          <span class="map-controls__badge" data-testid="line-filter-badge" aria-hidden="true">
            {lineFilter.length}
          </span>
        ) : null}
      </MapControlButton>

      <MapControlButton
        label="Favorites mode"
        class={`map-controls__favorites${showFavoritesOnly ? " map-controls__btn--active" : ""}`}
        pressed={showFavoritesOnly}
        onClick={toggleFavoritesMode}
      >
        <IconStar filled={showFavoritesOnly} />
      </MapControlButton>

      <div class="map-controls__zoom" data-testid="map-zoom-pill">
        <MapControlButton
          class="map-controls__btn--in-pill"
          label="Zoom in"
          onClick={zoomIn}
          disabled={!map}
        >
          <IconPlus />
        </MapControlButton>
        <MapControlButton
          class="map-controls__btn--in-pill"
          label="Zoom out"
          onClick={zoomOut}
          disabled={!map}
        >
          <IconMinus />
        </MapControlButton>
      </div>

      <MapControlButton
        label="Reset map to north"
        class="map-controls__compass"
        hidden={!showCompass}
        onClick={resetNorth}
        disabled={!map}
        style={`--map-bearing: ${bearing}deg`}
      >
        <span class="map-controls__compass-needle" aria-hidden="true">
          <IconCompass />
        </span>
      </MapControlButton>

      <LocateDock />
    </nav>
  );
}

export function MapControls() {
  return <MapControlColumn />;
}
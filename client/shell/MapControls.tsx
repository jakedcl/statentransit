import { useCallback, useEffect, useState } from "preact/hooks";
import type { Map as MlMap } from "maplibre-gl";
import { useLocation } from "wouter";
import { MapControlButton } from "../components/ui/MapControlButton";
import { IconStar } from "../components/ui/Icons";
import { useRouteFavorites } from "../lib/favorites";
import { useFavoritesOnly } from "../lib/favorites-only";
import { layersOnMapColumn, mapNeedsCompassControl } from "../lib/map-controls-state";
import { useSheet } from "./BottomSheet";
import { LayersToggleButton } from "./layers-toggle";
import { LocateDock } from "./LocateDock";
import { IconCompass, IconMinus, IconPlus } from "./shell-icons";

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
  const [path] = useLocation();
  const { active: showFavoritesOnly, toggle: toggleFavoritesMode } = useFavoritesOnly();
  const { favorites } = useRouteFavorites();
  const { desktop, snap } = useSheet();
  const layersOnMap = layersOnMapColumn(path, desktop, snap);
  const locateOnMap = path !== "/";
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
      {locateOnMap ? <LocateDock /> : null}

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

      {/* Useless with nothing starred, unless it is already on and needs a way off. */}
      {favorites.length > 0 || showFavoritesOnly ? (
        <MapControlButton
          label="Show only my favorite lines"
          class={`map-controls__favorites${showFavoritesOnly ? " map-controls__btn--active" : ""}`}
          pressed={showFavoritesOnly}
          onClick={toggleFavoritesMode}
        >
          <IconStar filled={showFavoritesOnly} />
        </MapControlButton>
      ) : null}

      {layersOnMap ? <LayersToggleButton /> : null}
    </nav>
  );
}

export function MapControls() {
  return <MapControlColumn />;
}
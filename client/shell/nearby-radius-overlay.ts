import type { Feature, Polygon } from "geojson";
import type { GeoJSONSource, Map as MlMap } from "maplibre-gl";
import { arrivalsNearRadiusMeters } from "@config/arrivals";
import { accuracyCirclePolygon } from "../lib/device-gps";

const SOURCE = "nearby-radius";

export type NearbyRadiusOverlay = {
  /** Draw the nearby search radius, or hide when `show` is false. */
  setRadius: (
    center: { lon: number; lat: number } | null,
    show: boolean,
    nearMiles?: number | null,
  ) => void;
  destroy: () => void;
};

function emptyCollection() {
  return { type: "FeatureCollection" as const, features: [] as Feature<Polygon>[] };
}

function ensureLayers(map: MlMap) {
  if (map.getSource(SOURCE)) return;
  map.addSource(SOURCE, { type: "geojson", data: emptyCollection() });
  map.addLayer({
    id: "nearby-radius-line",
    type: "line",
    source: SOURCE,
    paint: {
      "line-color": "#0039a6",
      "line-opacity": 0.2,
      "line-width": 1.25,
    },
  });
}

export function attachNearbyRadiusOverlay(map: MlMap): NearbyRadiusOverlay {
  let destroyed = false;

  const setData = (features: Feature<Polygon>[]) => {
    if (destroyed) return;
    const install = () => {
      if (destroyed) return;
      ensureLayers(map);
      (map.getSource(SOURCE) as GeoJSONSource)?.setData({
        type: "FeatureCollection",
        features,
      });
    };
    if (map.isStyleLoaded()) install();
    else map.once("load", install);
  };

  return {
    setRadius(center, show, nearMiles = null) {
      if (!show || !center) {
        setData([]);
        return;
      }
      const radiusMeters = arrivalsNearRadiusMeters(nearMiles);
      setData([accuracyCirclePolygon(center.lon, center.lat, radiusMeters)]);
    },
    destroy() {
      destroyed = true;
      if (!map.getStyle()) return;
      if (map.getLayer("nearby-radius-line")) map.removeLayer("nearby-radius-line");
      if (map.getLayer("nearby-radius-fill")) map.removeLayer("nearby-radius-fill");
      if (map.getSource(SOURCE)) map.removeSource(SOURCE);
    },
  };
}
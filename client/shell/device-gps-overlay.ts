import type { Feature, Polygon } from "geojson";
import type { GeoJSONSource, Map as MlMap } from "maplibre-gl";
import {
  accuracyCirclePolygon,
  shouldShowGpsAccuracyCircle,
  type DeviceGpsFix,
} from "../lib/device-gps";

const SOURCE = "device-gps-accuracy";

export type DeviceGpsOverlay = {
  setFix: (fix: DeviceGpsFix | null, show: boolean) => void;
  destroy: () => void;
};

function emptyCollection() {
  return { type: "FeatureCollection" as const, features: [] as Feature<Polygon>[] };
}

function ensureLayers(map: MlMap) {
  if (map.getSource(SOURCE)) return;
  map.addSource(SOURCE, { type: "geojson", data: emptyCollection() });
  map.addLayer({
    id: "device-gps-accuracy-fill",
    type: "fill",
    source: SOURCE,
    paint: {
      "fill-color": "#0a84ff",
      "fill-opacity": 0.12,
    },
  });
  map.addLayer({
    id: "device-gps-accuracy-line",
    type: "line",
    source: SOURCE,
    paint: {
      "line-color": "#0a84ff",
      "line-opacity": 0.22,
      "line-width": 1,
    },
  });
}

export function attachDeviceGpsOverlay(map: MlMap): DeviceGpsOverlay {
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
    setFix(fix, show) {
      if (!show || !fix || !shouldShowGpsAccuracyCircle(fix.accuracyMeters)) {
        setData([]);
        return;
      }
      setData([accuracyCirclePolygon(fix.lon, fix.lat, fix.accuracyMeters)]);
    },
    destroy() {
      destroyed = true;
      if (!map.getStyle()) return;
      if (map.getLayer("device-gps-accuracy-line")) map.removeLayer("device-gps-accuracy-line");
      if (map.getLayer("device-gps-accuracy-fill")) map.removeLayer("device-gps-accuracy-fill");
      if (map.getSource(SOURCE)) map.removeSource(SOURCE);
    },
  };
}
import { useEffect, useRef } from "preact/hooks";
import { ensureLeafletCss } from "../lib/leaflet-css";
import {
  addLightBasemapTiles,
  addZoomControl,
  clampMapToServiceArea,
  setInitialMapView,
} from "../lib/leaflet-basemap";
import { leafletBusDivIcon } from "../lib/leaflet-bus-marker";
import type { VehiclePosition } from "../lib/types";
import type { StoredUserLocation } from "../lib/user-location";

export default function RouteMap({
  vehicles,
  userLocation,
  routeId,
}: {
  vehicles: VehiclePosition[];
  userLocation: StoredUserLocation | null;
  routeId: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;
    void (async () => {
      const L = await import("leaflet");
      ensureLeafletCss();
      if (cancelled || !hostRef.current) return;

      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }

      const map = L.map(host, {
        zoomControl: false,
        attributionControl: true,
      });
      mapRef.current = map;
      addLightBasemapTiles(L, map);
      addZoomControl(L, map);
      clampMapToServiceArea(L, map);
      setInitialMapView(map, {
        lat: userLocation?.lat,
        lon: userLocation?.lon,
        zoom: 13,
      });

      const bounds = L.latLngBounds([]);
      for (const v of vehicles) {
        const lat = v.lat;
        const lon = v.lon;
        if (lat == null || lon == null || !Number.isFinite(lat)) continue;
        const pos: [number, number] = [lat, lon];
        bounds.extend(pos);
        L.marker(pos, {
          icon: leafletBusDivIcon(L, {
            routeShort: v.routeShortName ?? routeId,
          }),
          zIndexOffset: 800,
        })
          .bindPopup(v.currentStopName ?? routeId)
          .addTo(map);
      }

      if (userLocation) {
        const you: [number, number] = [userLocation.lat, userLocation.lon];
        bounds.extend(you);
        L.circleMarker(you, {
          radius: 8,
          color: "#111",
          weight: 2,
          fillColor: "#fff",
          fillOpacity: 1,
        })
          .bindPopup("You")
          .addTo(map);
      }

      if (bounds.isValid()) {
        map.fitBounds(bounds.pad(0.2));
      } else {
        map.setView([40.612, -74.075], 11);
      }
    })();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [vehicles, userLocation, routeId]);

  return (
    <div
      class="route-map-wrap"
      aria-label={`Live map for ${routeId}`}
      ref={hostRef}
    />
  );
}

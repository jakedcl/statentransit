import { useEffect, useMemo, useState } from "preact/hooks";
import { fetchNetworkMapBundle } from "../lib/api";
import { routeVehicleToCompact } from "../lib/route-vehicle-compact";
import type {
  NetworkMapData,
  NetworkMapLinesPayload,
  VehiclePosition,
} from "../lib/types";
import type { StoredUserLocation } from "../lib/user-location";
import NetworkMap from "./NetworkMap";

export default function RouteMap({
  vehicles,
  userLocation,
  routeId,
  lineRef,
}: {
  vehicles: VehiclePosition[];
  userLocation: StoredUserLocation | null;
  routeId: string;
  lineRef?: string;
}) {
  const [mapData, setMapData] = useState<NetworkMapData | null>(null);
  const [linesData, setLinesData] = useState<NetworkMapLinesPayload | null>(
    null,
  );
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetchNetworkMapBundle()
      .then(({ map, lines }) => {
        if (cancelled) return;
        setMapData(map);
        setLinesData(lines);
        setLoadError(false);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const hidden = useMemo(() => {
    if (!mapData) return new Set<string>();
    const h = new Set<string>();
    for (const key of Object.keys(mapData.routes)) {
      if (key !== routeId) h.add(key);
    }
    return h;
  }, [mapData, routeId]);

  const compactVehicles = useMemo(
    () =>
      vehicles
        .map((v) => routeVehicleToCompact(v, routeId, lineRef))
        .filter((v): v is NonNullable<typeof v> => v !== null),
    [vehicles, routeId, lineRef],
  );

  if (loadError) {
    return <p class="detail-meta">Couldn’t load map shapes.</p>;
  }
  if (!mapData || !linesData) {
    return <p class="detail-meta">Loading map…</p>;
  }

  return (
    <div class="route-map-wrap">
      <NetworkMap
        data={mapData}
        lines={linesData}
        vehicles={compactVehicles}
        hidden={hidden}
        selectedBusId={null}
        initialViewReady
        fitRouteId={routeId}
        initialSavedLocation={userLocation}
        hostClass="map-page__map network-map-host route-map-host"
        ariaLabel={`Route map for ${routeId}`}
        onStopPick={() => undefined}
        onBusPick={() => undefined}
        onMapPress={() => undefined}
      />
    </div>
  );
}
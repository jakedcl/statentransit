import {
  busesNearFerry,
  ferriesNearBusStop,
  stopCoordsKnown,
  walkingDirectionsUrl,
  type AlsoNearbyPlace,
} from "@config/nearby-other-modes";
import type { NearbyStopsBundle } from "@config/nearby-sim-stops";
import { titleCaseMtaLabel } from "../lib/mta-label";

export function StopExtras({
  lat,
  lon,
  mode,
  geo,
}: {
  lat: number | null | undefined;
  lon: number | null | undefined;
  mode: "bus" | "ferry";
  geo?: NearbyStopsBundle | null;
}) {
  if (!stopCoordsKnown(lat, lon) || lat == null || lon == null) return null;

  const places: AlsoNearbyPlace[] =
    mode === "bus" ? ferriesNearBusStop(lat, lon) : busesNearFerry(geo, lat, lon);

  return (
    <div class="stop-extras">
      <a
        class="stop-extras__walk"
        href={walkingDirectionsUrl(lat, lon)}
        rel="noopener noreferrer"
      >
        Walking directions in Google Maps
      </a>
      {places.length ? (
        <section class="stop-extras__nearby" aria-labelledby="also-nearby-title">
          <h2 id="also-nearby-title" class="stop-extras__heading">
            Also nearby
          </h2>
          <ul class="stop-extras__list">
            {places.map((place) => (
              <li key={place.stopId}>
                <a class="stop-extras__place" href={`/stop/${encodeURIComponent(place.stopId)}`}>
                  <span class="stop-extras__name">
                    {mode === "ferry" ? titleCaseMtaLabel(place.name) : place.name}
                  </span>
                  <span class="stop-extras__walk-min">{place.walkMinutes} min walk</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

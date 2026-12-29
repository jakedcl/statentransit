import { useSheetScrollAtHalf } from "../shell/BottomSheet";
import { StopCard } from "../components/StopCard";
import { useArrivalsFeed } from "../hooks/useArrivalsFeed";

const NEARBY_TITLE_ID = "embed-nearby-stops-title";

/**
 * SimBus Lite home body: the same nearby stop cards as `/`, without Where to?,
 * saved stops, banners, or footer chrome.
 */
export function EmbedHomeView() {
  useSheetScrollAtHalf();
  const {
    geo,
    geoPhase,
    stops,
    monitoring,
    monitoringLoading,
    commute,
    nearbyLoading,
    offline,
    lastFetchedAt,
  } = useArrivalsFeed();

  const showingSkeletons =
    geoPhase === "locating" ||
    (geoPhase === "ready" && nearbyLoading && stops.length === 0);
  const showingStops = geoPhase === "ready" && !showingSkeletons && stops.length > 0;

  return (
    <div class="arrivals-page">
      <div class="arrivals-panel-body">
        {showingSkeletons ? (
          <section class="nearby-stops" aria-busy="true" aria-labelledby={NEARBY_TITLE_ID}>
            <ul class="arrivals-stop-list arrivals-skeleton--cards" aria-hidden="true">
              {[0, 1].map((index) => (
                <li class="stop-card stop-card--arrivals" key={index}>
                  <div class="stop-card__head">
                    <div class="arrivals-skeleton__title" />
                  </div>
                  <ul class="arrivals-skeleton">
                    <li />
                    <li />
                    <li />
                  </ul>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {showingStops ? (
          <section class="nearby-stops" aria-labelledby={NEARBY_TITLE_ID}>
            <div class="nearby-stops__head">
              <h2 id={NEARBY_TITLE_ID} class="section-title">
                Nearby stops
              </h2>
            </div>
            <ul class="arrivals-stop-list">
              {stops.map((stop) => (
                <li key={stop.stopId}>
                  <StopCard
                    nearby={stop}
                    direction={commute ?? undefined}
                    service={geo ?? undefined}
                    nearbyMonitoring={{
                      data: monitoring[stop.stopId] ?? null,
                      loading:
                        monitoring[stop.stopId] === undefined && monitoringLoading,
                      error: monitoring[stop.stopId] === null,
                      asOf:
                        offline && monitoring[stop.stopId] != null ? lastFetchedAt : null,
                    }}
                  />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}
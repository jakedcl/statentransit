import { StopCard } from "../components/StopCard";
import { lazy, Suspense } from "preact/compat";
import { WhereToBar } from "../components/WhereToBar";
import { Banner } from "../components/ui/Banner";
import { Button } from "../components/ui/Button";
import { StateBlock } from "../components/ui/StateBlock";
import { formatNyTime } from "../lib/format";
import { ARRIVALS_NEAR_MILES } from "@config/arrivals";
import { useArrivalsFeed } from "../hooks/useArrivalsFeed";

// MapLibre is large; load it after the arrivals list can paint.
const ArrivalsMapStrip = lazy(() =>
  import("../components/ArrivalsMapStrip").then((m) => ({ default: m.ArrivalsMapStrip })),
);

/** `showMap={false}`: the app shell already has the map behind the sheet. */
export function HomePage({ showMap = true }: { showMap?: boolean }) {
  const {
    fixtureMode,
    geoPhase,
    commute,
    stops,
    monitoring,
    monitoringLoading,
    coords,
    offline,
    beyondRange,
    lastFetchedAt,
    nearbyLoading,
    nearbyError,
    refresh,
    nearestMode,
    showNearest,
    requestLocation,
    locating,
    geoMessage,
  } = useArrivalsFeed();
  const showingSkeletons =
    geoPhase === "locating" ||
    (geoPhase === "ready" && nearbyLoading && stops.length === 0);

  return (
    <div class="arrivals-page">
      <div class="arrivals-shell">
        {showMap ? (
          <Suspense fallback={<div class="arrivals-map-strip" aria-hidden="true" />}>
            <ArrivalsMapStrip
              userLat={coords?.lat}
              userLon={coords?.lon}
              stops={geoPhase === "ready" ? stops : []}
            />
          </Suspense>
        ) : null}

        <div class="arrivals-panel">
          <div class="arrivals-panel-chrome">
            <WhereToBar onLocate={requestLocation} locating={locating} />
            {geoMessage && geoPhase !== "denied" ? (
              <p class="where-to-locate-msg" role="status">
                {geoMessage}
              </p>
            ) : null}
          </div>

          <div class="arrivals-panel-body">
          {fixtureMode ? (
            <Banner>Demo mode — recorded MTA data</Banner>
          ) : null}
          {offline ? (
            <Banner>
              {lastFetchedAt
                ? `Offline · times from ${formatNyTime(lastFetchedAt)}`
                : "Offline · no saved times"}
            </Banner>
          ) : null}

          {showingSkeletons ? (
            <div aria-busy="true" aria-label="Nearby stops">
              <ul
                class="arrivals-stop-list arrivals-skeleton--cards"
                aria-hidden="true"
              >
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
            </div>
          ) : null}

          {geoPhase === "denied" || geoPhase === "unavailable" ? (
            <StateBlock
              message={
                geoPhase === "denied"
                  ? "Location is off."
                  : (geoMessage ?? "This browser can’t share location.")
              }
              detail={
                geoPhase === "denied"
                  ? "Turn it on to see buses near you, or browse every line on the map."
                  : "Browse every line on the map, or search for a stop above."
              }
              action={
                <div class="state-block__actions">
                  {geoPhase === "denied" ? (
                    <Button variant="primary" onClick={requestLocation}>
                      Use my location
                    </Button>
                  ) : null}
                  <a href="/map" class="ui-btn ui-btn--secondary">
                    Open the map
                  </a>
                </div>
              }
            />
          ) : null}

          {nearbyError && geoPhase === "ready" ? (
            <StateBlock
              message="Couldn’t load arrivals."
              action={
                <Button variant="primary" onClick={refresh}>
                  Retry
                </Button>
              }
            />
          ) : null}

          {geoPhase === "ready" &&
          !nearbyLoading &&
          !nearbyError &&
          stops.length === 0 ? (
            <StateBlock
              message={
                nearestMode
                  ? "No SIM stops on your commute side."
                  : "No SIM stops within 0.75 mi."
              }
              action={
                <div class="state-block__actions">
                  {!nearestMode ? (
                    <Button variant="secondary" onClick={showNearest}>
                      Show nearest
                    </Button>
                  ) : null}
                  <a href="/plan" class="ui-btn ui-btn--secondary">
                    Plan a trip
                  </a>
                </div>
              }
            />
          ) : null}

          {geoPhase === "ready" && !showingSkeletons && beyondRange && stops.length > 0 ? (
            <p class="arrivals-far-note">
              No SIM stops within {ARRIVALS_NEAR_MILES} mi. Nearest{" "}
              {stops.length === 1 ? "stop" : "stops"}:
            </p>
          ) : null}

          {geoPhase === "ready" && !showingSkeletons && stops.length > 0 ? (
            <ul class="arrivals-stop-list">
              {stops.map((stop) => (
                <li key={stop.stopId}>
                  <StopCard
                    nearby={stop}
                    direction={commute ?? undefined}
                    nearbyMonitoring={{
                      data: monitoring[stop.stopId] ?? null,
                      loading:
                        monitoringLoading ||
                        monitoring[stop.stopId] === undefined,
                      error: monitoring[stop.stopId] === null,
                      refresh,
                      asOf: offline ? lastFetchedAt : null,
                    }}
                  />
                </li>
              ))}
            </ul>
          ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
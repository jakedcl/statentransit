import { StopCard } from "../components/StopCard";
import { ArrivalsMapStrip } from "../components/ArrivalsMapStrip";
import { WhereToBar } from "../components/WhereToBar";
import { Banner } from "../components/ui/Banner";
import { Button } from "../components/ui/Button";
import { StateBlock } from "../components/ui/StateBlock";
import { formatNyTime } from "../lib/format";
import { useArrivalsFeed } from "../hooks/useArrivalsFeed";

export function HomePage() {
  const {
    fixtureMode,
    geoPhase,
    geoMessage,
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
  } = useArrivalsFeed();
  const showingSkeletons =
    geoPhase === "locating" ||
    (geoPhase === "ready" && nearbyLoading && stops.length === 0);

  return (
    <div class="arrivals-page">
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

      <ArrivalsMapStrip
        userLat={coords?.lat}
        userLon={coords?.lon}
        stops={geoPhase === "ready" ? stops : []}
      />
      <WhereToBar />

      {showingSkeletons ? (
        <div aria-busy="true" aria-label="Nearby stops">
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
        </div>
      ) : null}

      {geoPhase === "denied" ? (
        <StateBlock
          message="Location is off."
          action={
            <Button
              variant="primary"
              onClick={(e) => {
                e.stopPropagation();
                const bar = document.querySelector<HTMLElement>(".where-to-bar");
                if (!bar) return;
                bar.scrollIntoView({ block: "nearest" });
                bar.focus();
              }}
            >
              Search a stop
            </Button>
          }
        />
      ) : null}

      {geoPhase === "unavailable" ? (
        <StateBlock
          message={geoMessage ?? "This browser can’t share location."}
          action={
            <Button
              variant="primary"
              onClick={(e) => {
                e.stopPropagation();
                document.querySelector<HTMLElement>(".where-to-bar")?.focus();
              }}
            >
              Search a stop
            </Button>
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
          message="No SIM stops within 0.5 mi."
          action={
            <a href="/plan" class="ui-btn ui-btn--secondary">
              Plan a trip
            </a>
          }
        />
      ) : null}

      {geoPhase === "ready" && !showingSkeletons && beyondRange && stops.length > 0 ? (
        <p class="arrivals-far-note">
          No SIM stops within 0.5 mi. Nearest {stops.length === 1 ? "stop" : "stops"}:
        </p>
      ) : null}

      {geoPhase === "ready" && !showingSkeletons ? (
        <ul class="arrivals-stop-list">
          {stops.map((stop) => (
            <li key={stop.stopId}>
              <StopCard
                nearby={stop}
                direction={commute ?? undefined}
                nearbyMonitoring={{
                  data: monitoring[stop.stopId] ?? null,
                  loading: monitoringLoading || monitoring[stop.stopId] === undefined,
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
  );
}
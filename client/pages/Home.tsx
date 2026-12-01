import { StopCard } from "../components/StopCard";
import { ArrivalsMapStrip } from "../components/ArrivalsMapStrip";
import { WhereToBar } from "../components/WhereToBar";
import { Banner } from "../components/ui/Banner";
import { Button } from "../components/ui/Button";
import { StateBlock } from "../components/ui/StateBlock";
import { useArrivalsFeed } from "../hooks/useArrivalsFeed";

export function HomePage() {
  const {
    fixtureMode,
    geoPhase,
    geoMessage,
    commute,
    stops,
    offline,
    nearbyLoading,
    nearbyError,
    refresh,
    requestLocation,
  } = useArrivalsFeed();

  return (
    <div class="arrivals-page">
      {fixtureMode ? (
        <Banner>Demo mode — recorded MTA data</Banner>
      ) : null}
      {offline ? (
        <Banner>
          You’re offline — arrivals may be stale until you’re back online.
        </Banner>
      ) : null}

      <ArrivalsMapStrip />
      <WhereToBar />

      {geoPhase === "locating" ? (
        <div class="arrivals-status" aria-live="polite">
          <p class="arrivals-status__text">Finding nearby stops…</p>
          <ul class="arrivals-skeleton arrivals-skeleton--cards" aria-hidden="true">
            <li />
            <li />
          </ul>
        </div>
      ) : null}

      {geoPhase === "denied" || geoPhase === "unavailable" ? (
        <StateBlock
          message={
            geoMessage ??
            "Turn on location to see SIM stops within walking distance."
          }
          action={
            geoPhase === "denied" ? (
              <Button variant="secondary" onClick={requestLocation}>
                Try location again
              </Button>
            ) : null
          }
        />
      ) : null}

      {nearbyError && geoPhase === "ready" ? (
        <StateBlock
          message="Couldn’t load nearby stops."
          action={
            <Button variant="secondary" onClick={refresh}>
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
          message="No SIM stops within a half mile on your commute side."
          action={
            <a href="/plan" class="ui-btn ui-btn--secondary">
              Plan a trip
            </a>
          }
        />
      ) : null}

      {geoPhase === "ready" ? (
        <ul class="arrivals-stop-list">
          {stops.map((stop) => (
            <li key={stop.stopId}>
              <StopCard nearby={stop} direction={commute ?? undefined} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
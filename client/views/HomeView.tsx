import { useEffect, useRef, useState } from "preact/hooks";
import { StopCard } from "../components/StopCard";
import { WhereToBar } from "../components/WhereToBar";
import { Banner } from "../components/ui/Banner";
import { Button } from "../components/ui/Button";
import { StateBlock } from "../components/ui/StateBlock";
import { formatNyTime } from "../lib/format";
import { ARRIVALS_NEAR_MILES } from "@config/arrivals";
import { IconStar } from "../components/ui/Icons";
import { useArrivalsFeed } from "../hooks/useArrivalsFeed";
import { stopNextServiceIso } from "../lib/nearby-stop-service";
import { formatMinutesWithUnit } from "../lib/format";
import { stopPageHref } from "../components/ui/RouteBadge";
import { useSavedStops, type SavedStop } from "../lib/saved-stops";
import type { NearbySimStop, StopMonitoringPayload } from "../lib/types";
import { useScene } from "../shell/scene";
import { useSheet } from "../shell/BottomSheet";

const SAVED_COLLAPSED = 4;
const MAP_ZOOM = 15;

/** "5 min" for the soonest bus we already have times for, else null. */
function savedNextLabel(
  payload: StopMonitoringPayload | null | undefined,
): string | null {
  const iso = stopNextServiceIso(payload);
  if (!iso) return null;
  const minutes = Math.max(
    0,
    Math.round((Date.parse(iso) - Date.now()) / 60_000),
  );
  return formatMinutesWithUnit(minutes);
}

/**
 * Saved stops under "Where to?". Name only unless the stop is also a nearby card,
 * whose times we already fetched (no extra requests on first load).
 */
function SavedStops({
  saved,
  monitoring,
}: {
  saved: SavedStop[];
  monitoring: Partial<Record<string, StopMonitoringPayload | null>>;
}) {
  const [expanded, setExpanded] = useState(false);
  if (saved.length === 0) return null;
  const shown = expanded ? saved : saved.slice(0, SAVED_COLLAPSED);
  return (
    <section class="saved-stops" aria-label="Saved stops">
      <h2 class="saved-stops__title">Saved</h2>
      <ul class="saved-stops__list">
        {shown.map((stop) => {
          const next = savedNextLabel(monitoring[stop.stopId]);
          return (
            <li key={stop.stopId}>
              <a class="saved-stop" href={stopPageHref(stop.stopId)}>
                <span class="saved-stop__icon" aria-hidden="true">
                  <IconStar filled />
                </span>
                <span class="saved-stop__name">{stop.name}</span>
                {next ? <span class="saved-stop__next">{next}</span> : null}
              </a>
            </li>
          );
        })}
      </ul>
      {saved.length > SAVED_COLLAPSED ? (
        <button
          type="button"
          class="saved-stops__more"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Show fewer" : `Show all ${saved.length}`}
        </button>
      ) : null}
    </section>
  );
}

function nearestStop(stops: NearbySimStop[]): NearbySimStop {
  return stops.reduce((best, s) =>
    s.distanceMeters < best.distanceMeters ? s : best,
  );
}

/** Home: Where to?, saved stops, and arrivals at the stops near you. The map is behind the sheet. */
export function HomeView() {
  const { setFocus } = useScene();
  const { setSnap } = useSheet();
  const { saved } = useSavedStops();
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

  // Point the map at the nearest stop (else at you) once per location, not on every poll.
  const focusedFor = useRef<string | null>(null);
  useEffect(() => {
    if (geoPhase !== "ready" || !coords || nearbyLoading) return;
    const key = `${coords.lat},${coords.lon}`;
    if (focusedFor.current === key) return;
    if (stops.length > 0) {
      const target = nearestStop(stops);
      setFocus({ lat: target.lat, lon: target.lon, zoom: MAP_ZOOM });
      focusedFor.current = key;
    } else {
      setFocus({ lat: coords.lat, lon: coords.lon, zoom: MAP_ZOOM });
      focusedFor.current = key;
    }
  }, [geoPhase, coords, stops, nearbyLoading, setFocus]);

  const showingSkeletons =
    geoPhase === "locating" ||
    (geoPhase === "ready" && nearbyLoading && stops.length === 0);

  return (
    <div class="arrivals-page">
      <div class="arrivals-panel-chrome">
        <WhereToBar onLocate={requestLocation} locating={locating} />
        {geoMessage && geoPhase !== "denied" ? (
          <p class="where-to-locate-msg" role="status">
            {geoMessage}
          </p>
        ) : null}
      </div>

      <div class="arrivals-panel-body">
        <SavedStops saved={saved} monitoring={monitoring} />
        {fixtureMode ? <Banner>Demo mode — recorded MTA data</Banner> : null}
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
                <Button variant="secondary" onClick={() => setSnap("peek")}>
                  Show the map
                </Button>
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

        {geoPhase === "ready" &&
        !showingSkeletons &&
        beyondRange &&
        stops.length > 0 ? (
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
  );
}

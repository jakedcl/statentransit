import { ScheduleClock } from "../lib/schedule-clock";
import { useContext, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { StopCard } from "../components/StopCard";
import { WhereToBar } from "../components/WhereToBar";
import { LocationMenuControl } from "../shell/location-menu";
import { RefreshButton } from "../components/ui/RefreshButton";
import { LayersToggleButton } from "../shell/layers-toggle";
import { useSheet, useSheetScrollAtHalf } from "../shell/BottomSheet";
import { Banner } from "../components/ui/Banner";
import { Button } from "../components/ui/Button";
import { StateBlock } from "../components/ui/StateBlock";
import { formatMtaDisplayName, formatNyTime } from "../lib/format";
import { ARRIVALS_NEAR_MILES } from "@config/arrivals";
import { NYCFERRY_AGENCY_ID } from "@config/multimodal-hubs";
import { UNOFFICIAL_DISCLAIMER } from "@config/site-copy";
import { IconStar } from "../components/ui/Icons";
import { useArrivalsFeed } from "../hooks/useArrivalsFeed";
import { stopNextServiceLabel } from "../lib/nearby-stop-service";
import { stopPageHref } from "../lib/route-hrefs";
import { useSavedStops, type SavedStop } from "../lib/saved-stops";
import type { StopMonitoringPayload } from "../lib/types";
import { consumeSuppressHomeMapFocus } from "../lib/map-dismiss";
import { haversineMeters } from "@config/geo";
import { BrandWordmark } from "../components/BrandWordmark";
import {
  focusOnFarStop,
  type LatLon,
  shouldFocusHomeMap,
} from "../lib/home-map-focus";
import { useScene } from "../shell/scene";
import { MapFilterNotes } from "../components/MapFilterNotes";
import { MAP_FILTER_SHOW_ALL_LABEL } from "@config/map-filter-ui";
import { useLineFilter } from "../lib/line-filter";
import { applyDowntownHubLocation } from "../lib/downtown-hub";
import { NearbyLocationNote } from "../components/NearbyLocationNote";
import { LocationFreshnessNote } from "../components/LocationFreshnessNote";
import { NearbyStopsLocationLabel } from "../components/NearbyStopsLocationLabel";
import { FerryNearbyCard } from "../components/FerryCard";
import { useFerryNearby } from "../hooks/useFerryNearby";
import { useNewRowMotion } from "../lib/motion";

const SAVED_COLLAPSED = 2;
const MAP_ZOOM = 14;
const NEARBY_TITLE_ID = "nearby-stops-title";
/** Last home-map focus; kept across HomeView remounts so Back does not jump to GPS. */
let homeFocusedAt: LatLon | null = null;
let homeFramedNearby = false;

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
  const now = useContext(ScheduleClock);
  const [expanded, setExpanded] = useState(false);
  if (saved.length === 0) return null;
  const shown = expanded ? saved : saved.slice(0, SAVED_COLLAPSED);
  return (
    <section class="saved-stops" aria-label="Saved stops">
      <h2 class="saved-stops__title">Saved</h2>
      <ul class="saved-stops__list">
        {shown.map((stop) => {
          const next = stopNextServiceLabel(monitoring[stop.stopId], now);
          return (
            <li key={stop.stopId}>
              <a class="saved-stop" href={stopPageHref(stop.stopId)}>
                <span class="saved-stop__icon" aria-hidden="true">
                  <IconStar filled />
                </span>
                <span class="saved-stop__name">{formatMtaDisplayName(stop.name)}</span>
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
          aria-label={
            expanded ? "Show fewer saved stops" : `Show all ${saved.length} saved stops`
          }
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Show fewer" : `Show all ${saved.length}`}
        </button>
      ) : null}
    </section>
  );
}

/** Home: Where to?, saved stops, and arrivals at the stops near you. The map is behind the sheet. */
export function HomeView() {
  const [at, setAt] = useState<Date>();
  return (
    <ScheduleClock.Provider value={at}>
      <NearbyBoard key={at?.toISOString() ?? "live"} setAt={setAt} />
    </ScheduleClock.Provider>
  );
}

function NearbyBoard({ setAt }: { setAt: (at?: Date) => void }) {
  const at = useContext(ScheduleClock);
  const { desktop } = useSheet();
  const dropdown = useRef<HTMLDivElement>(null);
  useSheetScrollAtHalf();
  const { setFocus, setScene, userLocationIsCustom, showFerry, showNycFerry } = useScene();
  const { saved } = useSavedStops();
  const { active: lineFilterOn, clear: clearLineFilter } = useLineFilter();
  const {
    fixtureMode,
    scheduleReliable,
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
    geo,
    atHub,
    gpsOutsideServiceArea,
  } = useArrivalsFeed(at);
  const ferryNearby = useFerryNearby(
    geoPhase === "ready" ? coords : null,
    geoPhase === "ready",
    { showFerry, showNycFerry },
  );

  // The hub list is Staten Island-bound, so the map and its direction button start there too.
  useEffect(() => {
    if (!atHub) return;
    setScene({ pageDirection: "to_staten_island" });
    return () => setScene({ pageDirection: null });
  }, [atHub, setScene]);

  // Point the map at you when the page opens or your location really changes. GPS updates
  // arrive every few seconds with a little drift; those must not drag the map back after you pan.
  // These survive HomeView unmount so Back from a stop or route does not re-center on GPS.
  useEffect(() => {
    if (geoPhase !== "ready" || !coords) return;
    if (consumeSuppressHomeMapFocus()) {
      homeFocusedAt = coords;
      homeFramedNearby = true;
      return;
    }
    if (!shouldFocusHomeMap(homeFocusedAt, coords)) return;
    homeFocusedAt = coords;
    homeFramedNearby = false;
    setFocus({ lat: coords.lat, lon: coords.lon, zoom: MAP_ZOOM });
  }, [geoPhase, coords, setFocus]);

  // The first list for a place decides the framing: with nothing within walking distance, zoom
  // out to include the nearest stop. Later filter changes must not move the map.
  useEffect(() => {
    if (!coords || !stops.length || homeFramedNearby) return;
    const nearest = stops.reduce((a, b) => (b.distanceMeters < a.distanceMeters ? b : a));
    // The list can still be the previous place's for a moment after you move.
    const away = haversineMeters(coords.lat, coords.lon, nearest.lat, nearest.lon);
    if (Math.abs(away - nearest.distanceMeters) > 100) return;
    homeFramedNearby = true;
    if (beyondRange) setFocus(focusOnFarStop(coords, nearest));
  }, [beyondRange, coords, stops, setFocus]);

  const showingSkeletons =
    geoPhase === "locating" ||
    (geoPhase === "ready" && nearbyLoading && stops.length === 0);
  const showingStops = geoPhase === "ready" && !showingSkeletons && stops.length > 0;

  const stopListRef = useRef<HTMLUListElement>(null);
  useNewRowMotion(stopListRef, showingStops ? stops.map((stop) => stop.stopId) : []);

  const locationOffState = useMemo(
    () =>
      geoPhase === "denied" || geoPhase === "failed" || geoPhase === "unavailable",
    [geoPhase],
  );

  const chromeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const content = document.querySelector(".sheet__content");
    const chrome = chromeRef.current;
    if (!content || !chrome) return;
    const onScroll = () => {
      chrome.classList.toggle("arrivals-panel-chrome--scrolled", content.scrollTop > 6);
    };
    content.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => content.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div class="arrivals-page">
      <div class="arrivals-panel-chrome" data-sheet-header ref={chromeRef}>
        <div class="panel-brand-row">
          <BrandWordmark tagline={!at} badge={at ? "Schedule" : "Live"} />
          {at && (
            <button class="schedule-reset" type="button" onClick={() => setAt()}>
              {at.toLocaleString("en-US", {
                timeZone: "America/New_York", month: "short", day: "numeric",
                hour: "numeric", minute: "2-digit",
              })}
              <span>Back to live</span>
            </button>
          )}
        </div>
        <div class="where-to-row where-to-row--home">
          <WhereToBar />
          <div class="where-to-row__tools" aria-label="Map shortcuts">
            <LocationMenuControl placement="chrome" setAt={setAt} dropdown={dropdown} />
            {!desktop ? <LayersToggleButton /> : null}
          </div>
        </div>
        <div class="where-to-dropdown" ref={dropdown} />
        {geoMessage && geoPhase !== "denied" && geoPhase !== "failed" ? (
          <p class="where-to-locate-msg" role="status">
            {geoMessage}
          </p>
        ) : null}
      </div>

      <div class="arrivals-panel-body">
        <SavedStops saved={saved} monitoring={monitoring} />
        {!at && fixtureMode ? <Banner>Demo mode — recorded MTA data</Banner> : null}
        {!at && !fixtureMode && !scheduleReliable ? (
          <Banner>
            Published bus schedules may be out of date; live arrivals are still shown.
          </Banner>
        ) : null}
        {offline ? (
          <Banner>
            {lastFetchedAt
              ? `Offline · times from ${formatNyTime(lastFetchedAt)}`
              : "Offline · no saved times"}
          </Banner>
        ) : null}

        <MapFilterNotes />

        {!at && geoPhase === "ready" ? (
          <LocationFreshnessNote onUseMyLocation={requestLocation} />
        ) : null}

        {showingSkeletons ? (
          <section class="nearby-stops" aria-busy="true" aria-labelledby={NEARBY_TITLE_ID}>
            <div class="nearby-stops__head">
              <h2 id={NEARBY_TITLE_ID} class="section-title">
                Nearby stops
              </h2>
            </div>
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
          </section>
        ) : null}

        {locationOffState ? (
          <StateBlock
            class="state-block--location-off"
            message={
              geoPhase === "denied"
                ? "Find your bus."
                : geoPhase === "failed"
                  ? "Couldn’t find you."
                  : (geoMessage ?? "This browser can’t share location.")
            }
            detail={
              geoPhase === "denied"
                ? geoMessage
                : geoPhase === "failed"
                  ? "Your phone didn’t answer in time. Check your signal and try again, or pick a spot instead."
                  : "Tell us where you are to see buses."
            }
            action={
              <div class="state-block__actions state-block__actions--location-off">
                {geoPhase === "denied" || geoPhase === "failed" ? (
                  <Button variant="primary" onClick={requestLocation}>
                    {geoPhase === "failed" ? "Try again" : "Show buses near me"}
                  </Button>
                ) : null}
                <Button variant="secondary" onClick={() => applyDowntownHubLocation(setScene)}>
                  I’m in Manhattan
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => setScene({ locateCustomPickerOpen: true })}
                >
                  Search for a place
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
              lineFilterOn
                ? "No stops for your picked lines nearby."
                : nearestMode
                  ? "No SIM stops on your commute side."
                  : `No SIM stops within ${ARRIVALS_NEAR_MILES} mi.`
            }
            action={
              <div class="state-block__actions">
                {lineFilterOn ? (
                  <Button variant="secondary" onClick={clearLineFilter}>
                    {MAP_FILTER_SHOW_ALL_LABEL}
                  </Button>
                ) : null}
                {!nearestMode && !lineFilterOn ? (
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

        {ferryNearby
          .filter((row) => !row.failed)
          .map((row) => (
            <section
              key={row.terminal.stopId}
              class="nearby-stops"
              aria-label={
                row.terminal.agencyId === NYCFERRY_AGENCY_ID
                  ? "Nearby NYC Ferry"
                  : "Nearby SI Ferry"
              }
            >
              <FerryNearbyCard
                terminal={row.terminal}
                departures={row.departures}
                loading={row.loading}
              />
            </section>
          ))}

        {showingStops ? (
          <section class="nearby-stops" aria-labelledby={NEARBY_TITLE_ID}>
            <div class="nearby-stops__head">
              <h2 id={NEARBY_TITLE_ID} class="section-title">
                Nearby stops
              </h2>
              <div class="nearby-stops__head-actions">
                {userLocationIsCustom && !gpsOutsideServiceArea ? (
                  <NearbyStopsLocationLabel atHub={atHub} stops={stops} />
                ) : null}
                <RefreshButton
                  label="Refresh arrivals"
                  loading={monitoringLoading}
                  onClick={refresh}
                />
              </div>
            </div>
            {gpsOutsideServiceArea ? (
              <NearbyLocationNote
                atHub={atHub}
                stops={stops}
                onUseMyLocation={requestLocation}
                locating={locating}
                onSetCustomLocation={() => setScene({ locateCustomPickerOpen: true })}
              />
            ) : null}
            {beyondRange ? (
              <p class="arrivals-far-note">
                No SIM stops within {ARRIVALS_NEAR_MILES} mi. Nearest{" "}
                {stops.length === 1 ? "stop" : "stops"}:
              </p>
            ) : null}
            <ul class="arrivals-stop-list" ref={stopListRef}>
              {stops.map((stop) => (
                <li key={stop.stopId}>
                  <StopCard
                    nearby={stop}
                    direction={commute ?? undefined}
                    service={geo ?? undefined}
                    nearbyMonitoring={{
                      data: monitoring[stop.stopId] ?? null,
                      loading:
                        monitoring[stop.stopId] === undefined &&
                        monitoringLoading,
                      error: monitoring[stop.stopId] === null,
                      asOf: offline && monitoring[stop.stopId] != null ? lastFetchedAt : null,
                    }}
                  />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <footer class="home-footer">
          <p>{UNOFFICIAL_DISCLAIMER}</p>
          <a class="home-footer__link" href="/about">
            About
          </a>
          <a class="home-footer__link" href="/privacy">
            Privacy
          </a>
          <a class="home-footer__link" href="/feedback">
            Send feedback
          </a>
        </footer>
      </div>
    </div>
  );
}

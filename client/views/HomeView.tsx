import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { StopCard } from "../components/StopCard";
import { WhereToBar } from "../components/WhereToBar";
import { LocationMenuControl } from "../shell/location-menu";
import { LayersToggleButton } from "../shell/layers-toggle";
import { useSheet } from "../shell/BottomSheet";
import { Banner } from "../components/ui/Banner";
import { Button } from "../components/ui/Button";
import { StateBlock } from "../components/ui/StateBlock";
import { formatMtaDisplayName, formatNyTime } from "../lib/format";
import { ARRIVALS_NEAR_MILES } from "@config/arrivals";
import { IconStar } from "../components/ui/Icons";
import { useArrivalsFeed } from "../hooks/useArrivalsFeed";
import { stopNextServiceLabel } from "../lib/nearby-stop-service";
import { stopPageHref } from "../lib/route-hrefs";
import { useSavedStops, type SavedStop } from "../lib/saved-stops";
import type { NearbySimStop, StopMonitoringPayload } from "../lib/types";
import type { CommuteDirection } from "@config/favorites";
import type { TravelDirectionFilter } from "@config/travel-direction-filter";
import { consumeSuppressHomeMapFocus } from "../lib/map-dismiss";
import { type LatLon, shouldFocusHomeMap } from "../lib/home-map-focus";
import { useScene } from "../shell/scene";
import { MapFilterNotes } from "../components/MapFilterNotes";
import { MAP_FILTER_SHOW_ALL_LABEL } from "@config/map-filter-ui";
import { useLineFilter } from "../lib/line-filter";
import { useFavoritesOnly } from "../lib/favorites-only";
import { applyDowntownHubLocation, DOWNTOWN_HUB_LABEL } from "../lib/downtown-hub";
import {
  nearbyLocationNoteNearPlace,
  nearbyLocationNoteSubline,
  nearbyLocationNoteTitle,
  OUT_OF_SIM_SERVICE_AREA_HEADLINE,
  outOfAreaFallbackSubline,
} from "../lib/nearby-location-note";
import {
  applyOutOfAreaGpsFallback,
  applyStatenIslandExploreLocation,
  STATEN_ISLAND_EXPLORE_LABEL,
} from "../lib/service-area-fallback";

const SAVED_COLLAPSED = 2;
const MAP_ZOOM = 14;
const NEARBY_TITLE_ID = "nearby-stops-title";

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
          const next = stopNextServiceLabel(monitoring[stop.stopId]);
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

/** GPS was outside the SIM corridor: explain the fallback and offer other explore points. */
function OutOfAreaLocationNote({
  atHub,
  stops,
  onUseMyLocation,
  locating,
  onSetCustomLocation,
}: {
  atHub: boolean;
  stops: NearbySimStop[];
  onUseMyLocation: () => void;
  locating: boolean;
  onSetCustomLocation: () => void;
}) {
  const nearPlace = nearbyLocationNoteNearPlace(atHub, stops);
  const { setScene } = useScene();
  return (
    <div class="hub-note hub-note--out-of-area" data-testid="hub-note">
      <p class="hub-note__text">
        <strong>{OUT_OF_SIM_SERVICE_AREA_HEADLINE}</strong>
        <span class="hub-note__sub">
          {outOfAreaFallbackSubline(atHub)}
          {nearPlace ? (
            <>
              {" · near "}
              <span class="hub-note__near-place">{nearPlace}</span>
            </>
          ) : null}
          {atHub ? " · To Staten Island · soonest first" : null}
        </span>
      </p>
      <div class="hub-note__actions">
        <button
          type="button"
          class="hub-note__action"
          onClick={onUseMyLocation}
          disabled={locating}
        >
          {locating ? "Locating…" : "Use my location"}
        </button>
        <button type="button" class="hub-note__action hub-note__action--secondary" onClick={onSetCustomLocation}>
          Custom location
        </button>
        <button
          type="button"
          class="hub-note__action hub-note__action--secondary"
          onClick={() =>
            atHub
              ? applyStatenIslandExploreLocation(setScene)
              : applyOutOfAreaGpsFallback(setScene)
          }
        >
          {atHub ? STATEN_ISLAND_EXPLORE_LABEL : DOWNTOWN_HUB_LABEL}
        </button>
      </div>
    </div>
  );
}

/** Custom pin or hub preset: where Nearby is looking, and the way back to GPS. */
function NearbyLocationNote({
  atHub,
  travelDirectionFilter,
  commute,
  stops,
  onUseMyLocation,
  locating,
}: {
  atHub: boolean;
  travelDirectionFilter: TravelDirectionFilter;
  commute: CommuteDirection | null;
  stops: NearbySimStop[];
  onUseMyLocation: () => void;
  locating: boolean;
}) {
  const title = nearbyLocationNoteTitle(atHub);
  const nearPlace = nearbyLocationNoteNearPlace(atHub, stops);
  const sub = nearbyLocationNoteSubline(atHub, travelDirectionFilter, commute);
  return (
    <div class="hub-note" data-testid="hub-note">
      <p class="hub-note__text">
        <strong>{title}</strong>
        {nearPlace ? (
          <>
            {"\u00a0·\u00a0near "}
            <span class="hub-note__near-place">{nearPlace}</span>
          </>
        ) : null}
        <span class="hub-note__sub">{sub}</span>
      </p>
      <button
        type="button"
        class="hub-note__action"
        onClick={onUseMyLocation}
        disabled={locating}
      >
        {locating ? "Locating…" : "Use my location"}
      </button>
    </div>
  );
}

/** Home: Where to?, saved stops, and arrivals at the stops near you. The map is behind the sheet. */
export function HomeView() {
  const { desktop, setScrollAtHalf } = useSheet();
  const { setFocus, setLayersOpen, setScene, userLocationIsCustom, travelDirectionFilter } =
    useScene();
  const { saved } = useSavedStops();
  const { active: lineFilterOn, clear: clearLineFilter } = useLineFilter();
  const { active: favoritesOnly } = useFavoritesOnly();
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
  } = useArrivalsFeed();

  // Point the map at you when the page opens or your location really changes. GPS updates
  // arrive every few seconds with a little drift; those must not drag the map back after you pan.
  const focusedAt = useRef<LatLon | null>(null);
  useEffect(() => {
    if (geoPhase !== "ready" || !coords) return;
    if (consumeSuppressHomeMapFocus()) {
      focusedAt.current = coords;
      return;
    }
    if (!shouldFocusHomeMap(focusedAt.current, coords)) return;
    focusedAt.current = coords;
    setFocus({ lat: coords.lat, lon: coords.lon, zoom: MAP_ZOOM });
  }, [geoPhase, coords, setFocus]);

  const showingSkeletons =
    geoPhase === "locating" ||
    (geoPhase === "ready" && nearbyLoading && stops.length === 0);
  const showingStops = geoPhase === "ready" && !showingSkeletons && stops.length > 0;

  const locationOffState = useMemo(
    () =>
      geoPhase === "denied" || geoPhase === "failed" || geoPhase === "unavailable",
    [geoPhase],
  );

  useLayoutEffect(() => {
    if (!locationOffState || desktop || !favoritesOnly) return;
    setScrollAtHalf(true);
    return () => setScrollAtHalf(false);
  }, [locationOffState, desktop, favoritesOnly, setScrollAtHalf]);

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
      <div class="arrivals-panel-chrome" ref={chromeRef}>
        <div class="where-to-row where-to-row--home">
          <WhereToBar />
          <div class="where-to-row__tools" aria-label="Map shortcuts">
            <LocationMenuControl placement="chrome" />
            {!desktop ? <LayersToggleButton /> : null}
          </div>
        </div>
        {geoMessage && geoPhase !== "denied" && geoPhase !== "failed" ? (
          <p class="where-to-locate-msg" role="status">
            {geoMessage}
          </p>
        ) : null}
      </div>

      <div class="arrivals-panel-body">
        <SavedStops saved={saved} monitoring={monitoring} />
        {fixtureMode ? <Banner>Demo mode — recorded MTA data</Banner> : null}
        {!fixtureMode && !scheduleReliable ? (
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

        {showingSkeletons ? (
          <section class="nearby-stops" aria-busy="true" aria-labelledby={NEARBY_TITLE_ID}>
            <h2 id={NEARBY_TITLE_ID} class="section-title">
              Nearby stops
            </h2>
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
                ? "Location is off."
                : geoPhase === "failed"
                  ? "Couldn’t find you."
                  : (geoMessage ?? "This browser can’t share location.")
            }
            detail={
              geoPhase === "denied"
                ? "Turn it on to see buses near you, or browse every line on the map."
                : geoPhase === "failed"
                  ? "Your phone didn’t answer in time. Check your signal and try again, or pick a spot instead."
                  : "Browse every line on the map, or search for a stop above."
            }
            action={
              <div class="state-block__actions state-block__actions--location-off">
                {geoPhase === "denied" || geoPhase === "failed" ? (
                  <Button variant="primary" onClick={requestLocation}>
                    {geoPhase === "failed" ? "Try again" : "Use my location"}
                  </Button>
                ) : null}
                <Button variant="secondary" onClick={() => applyDowntownHubLocation(setScene)}>
                  {DOWNTOWN_HUB_LABEL}
                </Button>
                <a href="/plan" class="ui-btn ui-btn--secondary">
                  Plan a trip
                </a>
                <Button variant="secondary" onClick={() => setLayersOpen(true)}>
                  All lines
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

        {showingStops ? (
          <section class="nearby-stops" aria-labelledby={NEARBY_TITLE_ID}>
            <h2 id={NEARBY_TITLE_ID} class="section-title">
              Nearby stops
            </h2>
            {gpsOutsideServiceArea ? (
              <OutOfAreaLocationNote
                atHub={atHub}
                stops={stops}
                onUseMyLocation={requestLocation}
                locating={locating}
                onSetCustomLocation={() => setScene({ locateCustomPickerOpen: true })}
              />
            ) : userLocationIsCustom ? (
              <NearbyLocationNote
                atHub={atHub}
                travelDirectionFilter={travelDirectionFilter}
                commute={commute}
                stops={stops}
                onUseMyLocation={requestLocation}
                locating={locating}
              />
            ) : null}
            {beyondRange ? (
              <p class="arrivals-far-note">
                No SIM stops within {ARRIVALS_NEAR_MILES} mi. Nearest{" "}
                {stops.length === 1 ? "stop" : "stops"}:
              </p>
            ) : null}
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
                        monitoring[stop.stopId] === undefined &&
                        monitoringLoading,
                      error: monitoring[stop.stopId] === null,
                      refresh,
                      asOf: offline && monitoring[stop.stopId] != null ? lastFetchedAt : null,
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

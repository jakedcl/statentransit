import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { ResultCard, ResultCardSkeleton } from "../components/plan/ResultCard";
import { useSheet, useSheetSnap } from "../shell/BottomSheet";
import { LayersToggleButton } from "../shell/layers-toggle";
import { useSheetHeaderTools } from "../shell/SheetHeaderTools";
import { layersOnMapColumn } from "../lib/map-controls-state";
import { useSceneFields, type SceneTrip } from "../shell/scene";
import { Banner } from "../components/ui/Banner";
import { Button } from "../components/ui/Button";
import { IconButton } from "../components/ui/IconButton";
import { LocateButton } from "../components/ui/LocateButton";
import { IconSearch, IconSwap } from "../components/ui/Icons";
import { SearchField } from "../components/ui/SearchField";
import { StateBlock } from "../components/ui/StateBlock";
import { formatNextService, formatNyTime } from "../lib/format";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import { useSearchListboxDismiss } from "../hooks/useSearchListboxDismiss";
import {
  fetchGeocodeSearch,
  fetchHealth,
  fetchStopSuggestions,
  fetchTripPlan,
} from "../lib/api";
import { geocodeFocusForPlanner } from "@config/planner-suggestions";
import { isInSimServiceArea } from "@config/sim-service-area";
import { tripPlanNoRouteDetail } from "@config/trip-plan-messages";
import { ferryPlannerHint } from "@config/multimodal-hubs";
import { spin, tradePlaces } from "../lib/motion";
import { titleCaseMtaLabel } from "../lib/mta-label";
import { locatedStartLabel, suggestionDetail, suggestionDisplayLabel } from "../lib/plan-labels";
import {
  mergeTripSuggestions,
  type PlannerSuggestionContext,
  type TripPlannerSuggestion,
} from "../lib/trip-suggestions";
import { readCurrentPosition, resolvePlaceAt } from "../lib/trip-start-location";
import { dedupeTripPlanOptions } from "@config/trip-plan-display-dedupe";
import type { NearestScopedStop, TripPlanOption } from "../lib/types";
import type { NoStopsNearbyEnd } from "@config/trip-planner";
import {
  isCustomUserLocation,
  readUserLocation,
  saveGpsUserLocation,
  storedLocationForTripPlannerLocate,
  storedLocationPrefillsTripStart,
  type StoredUserLocation,
} from "../lib/user-location";

type Endpoint = {
  label: string;
  lat: number;
  lon: number;
};

function emptyEndpoint(): Endpoint {
  return { label: "", lat: NaN, lon: NaN };
}

function isReady(point: Endpoint): boolean {
  return Number.isFinite(point.lat) && Number.isFinite(point.lon);
}

type TripField = "start" | "end";
type Lookup = { field: TripField; query: string };
const SUGGESTIONS_ID = "plan-suggestions";

const MAX_OPTIONS = 3;

export function PlanView() {
  const offline = useOnlineStatus();
  const [start, setStart] = useState<Endpoint>(emptyEndpoint());
  const [end, setEnd] = useState<Endpoint>(emptyEndpoint());
  const [startQuery, setStartQuery] = useState("");
  const [endQuery, setEndQuery] = useState("");
  const [locating, setLocating] = useState(false);
  const [activeField, setActiveField] = useState<TripField | null>(null);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [response, setResponse] = useState<{ lookup: Lookup; items: TripPlannerSuggestion[] } | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [phase, setPhase] = useState<
    "idle" | "loading" | "error" | "results" | "no-route"
  >("idle");
  const [options, setOptions] = useState<TripPlanOption[]>([]);
  const [selected, setSelected] = useState<TripPlanOption | null>(null);
  const [lastPlanAt, setLastPlanAt] = useState<string | null>(null);
  const [nextService, setNextService] = useState<string | null>(null);
  const [noRouteReason, setNoRouteReason] = useState<
    "not_running" | "no_stops_nearby" | "schedule_unavailable" | undefined
  >(undefined);
  const [nearestOriginStop, setNearestOriginStop] = useState<NearestScopedStop | null>(null);
  const [nearestDestStop, setNearestDestStop] = useState<NearestScopedStop | null>(null);
  const [noStopsNearbyEnd, setNoStopsNearbyEnd] = useState<NoStopsNearbyEnd | undefined>(
    undefined,
  );
  const [suggestionsPending, setSuggestionsPending] = useState(false);
  const [scheduleReliable, setScheduleReliable] = useState(true);
  const locationRequest = useRef(0);
  const planRequest = useRef(0);

  const locateStart = useCallback(async (
    stored: StoredUserLocation | null,
    source: "initial" | "destination-link" | "button",
  ) => {
    const request = ++locationRequest.current;
    const previousFocus = document.activeElement;
    setLocating(true);
    const readPosition = stored
      ? Promise.resolve({ coords: { latitude: stored.lat, longitude: stored.lon } })
      : readCurrentPosition(
          source === "button" ? { maximumAge: 5_000 } : undefined,
        );
    const position = await readPosition
      .then(({ coords }) => ({ lat: coords.latitude, lon: coords.longitude }))
      .catch(() => null);
    if (request !== locationRequest.current) return;

    if (
      position &&
      !stored &&
      !isInSimServiceArea(position.lat, position.lon)
    ) {
      setLocating(false);
      if (source === "button") {
        setStartQuery("");
        setStart(emptyEndpoint());
      }
      return;
    }

    const place = position ? await resolvePlaceAt(position.lat, position.lon) : null;
    if (request !== locationRequest.current) return;
    setLocating(false);

    if (position && place?.ok) {
      if (source === "button") {
        saveGpsUserLocation(position.lat, position.lon);
      }
      const customLabel =
        source !== "button" && stored && isCustomUserLocation(stored) && stored.label
          ? stored.label
          : null;
      const label = customLabel ?? locatedStartLabel(place.label);
      setStart({ label, lat: position.lat, lon: position.lon });
      setStartQuery(label);
    }

    if (source === "button" && place?.ok) {
      document.getElementById("trip-end")?.focus();
    } else if (
      document.activeElement === previousFocus ||
      (source === "button" && document.activeElement === document.body)
    ) {
      const focus = place?.ok || source === "destination-link" ? "end" : "start";
      document.getElementById(`trip-${focus}`)?.focus();
    }
  }, []);

  useEffect(() => {
    void fetchHealth()
      .then((h) => setScheduleReliable(h.scheduleReliable !== false))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const fromDestinationLink = new URLSearchParams(window.location.search).get("to") === "1";
    if (fromDestinationLink) document.getElementById("trip-end")?.focus();
    const stored = readUserLocation();
    const storedTripStart = storedLocationPrefillsTripStart(stored) ? stored : null;
    if (storedTripStart) {
      const label = storedTripStart.label?.trim() || "Picked spot";
      setStart({ label, lat: storedTripStart.lat, lon: storedTripStart.lon });
      setStartQuery(label);
      return () => {
        locationRequest.current += 1;
      };
    }
    void locateStart(
      storedLocationForTripPlannerLocate(stored),
      fromDestinationLink ? "destination-link" : "initial",
    );
    return () => {
      locationRequest.current += 1;
    };
  }, [locateStart]);

  const suggestionContext = useMemo<PlannerSuggestionContext>(() => {
    const field = lookup?.field;
    if (!field) return {};
    const origin =
      field === "end" && isReady(start)
        ? { lat: start.lat, lon: start.lon }
        : field === "start" && isReady(end)
          ? { lat: end.lat, lon: end.lon }
          : null;
    return { field, origin };
  }, [lookup?.field, start.lat, start.lon, end.lat, end.lon]);

  useEffect(() => {
    if (!lookup) {
      setSuggestionsPending(false);
      return;
    }
    let cancelled = false;
    setSuggestionsPending(true);
    const timer = window.setTimeout(async () => {
      const focus = geocodeFocusForPlanner(suggestionContext);
      const [stops, geo] = await Promise.all([
        fetchStopSuggestions(lookup.query),
        fetchGeocodeSearch(lookup.query, focus),
      ]);
      if (!cancelled) {
        setResponse({
          lookup,
          items: mergeTripSuggestions(
            lookup.query,
            stops,
            geo.results,
            8,
            suggestionContext,
          ),
        });
        setSuggestionsPending(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [lookup, suggestionContext]);

  const currentResponse = response?.lookup === lookup ? response : null;
  const suggestions = currentResponse?.items ?? [];
  const suggestionField = currentResponse?.lookup.field;
  const optionId = (index: number) => `${SUGGESTIONS_ID}-${index}`;
  const listboxFor = (field: TripField) => {
    const expanded = suggestionField === field && suggestions.length > 0;
    return {
      id: SUGGESTIONS_ID,
      expanded,
      activeOptionId: expanded && activeIndex >= 0 ? optionId(activeIndex) : undefined,
    };
  };

  const runPlan = useCallback(async (from: Endpoint, to: Endpoint) => {
    const request = ++planRequest.current;
    setOptions([]);
    setSelected(null);
    setNextService(null);
    setNoRouteReason(undefined);
    setNearestOriginStop(null);
    setNearestDestStop(null);
    setNoStopsNearbyEnd(undefined);
    if (!isReady(from) || !isReady(to)) {
      setPhase("idle");
      return;
    }

    setPhase("loading");
    try {
      const payload = await fetchTripPlan(from.lat, from.lon, to.lat, to.lon);
      if (request !== planRequest.current) return;
      const nextOptions = dedupeTripPlanOptions(
        payload.options,
      ).slice(0, MAX_OPTIONS) as TripPlanOption[];
      setLastPlanAt(new Date().toISOString());
      const reliable = payload.scheduleReliable !== false;
      setScheduleReliable(reliable);
      const nextLine =
        !nextOptions.length &&
        reliable &&
        payload.reason === "not_running" &&
        payload.nextServiceAt
          ? formatNextService(payload.nextServiceAt)
          : null;
      setNextService(nextLine);
      setNoRouteReason(
        !nextOptions.length && payload.reason ? payload.reason : undefined,
      );
      setNearestOriginStop(payload.nearestOriginStop ?? null);
      setNearestDestStop(payload.nearestDestinationStop ?? null);
      setNoStopsNearbyEnd(payload.noStopsNearbyEnd);
      setOptions(nextOptions);
      setSelected(nextOptions[0] ?? null);
      setPhase(nextOptions.length ? "results" : "no-route");
    } catch {
      if (request === planRequest.current) setPhase("error");
    }
  }, []);

  useEffect(() => {
    void runPlan(start, end);
    return () => { planRequest.current += 1; };
  }, [start, end, runPlan]);

  const wasOffline = useRef(offline);
  useEffect(() => {
    if (wasOffline.current && !offline) void runPlan(start, end);
    wasOffline.current = offline;
  }, [offline, runPlan, start, end]);

  const applySuggestion = (field: TripField, item: TripPlannerSuggestion) => {
    const label = suggestionDisplayLabel(item);
    const point = { label, lat: item.lat, lon: item.lon };
    if (field === "start") {
      setStart(point);
      setStartQuery(label);
      locationRequest.current += 1;
      setLocating(false);
    } else {
      setEnd(point);
      setEndQuery(label);
    }
    setLookup(null);
    setActiveIndex(-1);
  };

  const onFieldInput = (field: TripField, value: string) => {
    setActiveIndex(-1);
    const query = value.trim();
    setLookup(query.length >= 2 ? { field, query } : null);
    if (field === "start") {
      locationRequest.current += 1;
      setLocating(false);
      setStartQuery(value);
      setStart(emptyEndpoint());
    } else {
      setEndQuery(value);
      setEnd(emptyEndpoint());
    }
  };

  const closeSuggestions = () => {
    setLookup(null);
    setActiveIndex(-1);
  };

  const dismissSuggestions = () => {
    closeSuggestions();
    setActiveField(null);
  };

  const { surfaceRootRef, onInputBlur } = useSearchListboxDismiss(dismissSuggestions, {
    inputIds: ["trip-start", "trip-end"],
    listboxId: SUGGESTIONS_ID,
  });

  const onFieldKeyDown = (
    field: TripField,
    e: {
      key: string;
      isComposing: boolean;
      shiftKey?: boolean;
      preventDefault(): void;
    },
  ) => {
    if (e.isComposing) return;
    if (e.key === "Tab" && !e.shiftKey && field === "start") {
      if (lookup?.field === "start") closeSuggestions();
      e.preventDefault();
      document.getElementById("trip-end")?.focus();
      return;
    }
    if (lookup?.field !== field) return;
    if (e.key === "Escape") {
      e.preventDefault();
      closeSuggestions();
      return;
    }
    if (!suggestions.length) return;
    if (e.key === "Enter") {
      e.preventDefault();
      applySuggestion(field, suggestions[Math.max(0, activeIndex)]);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const last = suggestions.length - 1;
      const index = e.key === "ArrowDown" ? Math.min(activeIndex + 1, last)
        : activeIndex < 0 ? last : Math.max(0, activeIndex - 1);
      setActiveIndex(index);
      document.getElementById(optionId(index))?.scrollIntoView({ block: "nearest" });
    }
  };

  const swap = () => {
    locationRequest.current += 1;
    setLocating(false);
    closeSuggestions();
    setStart(end);
    setEnd(start);
    setStartQuery(end.label);
    setEndQuery(start.label);
    tradePlaces(document.getElementById("trip-start"), document.getElementById("trip-end"));
    spin(document.querySelector(".plan-swap-btn svg"), 180);
  };

  const mappedTrip = selected && isReady(start) && isReady(end) && phase === "results"
    ? selected : null;

  // The trip is drawn on the shared map (shell/trip-overlay.ts). Full sheet while
  // choosing the destination, half once a trip is on the map so the map is visible.
  const sceneTrip = useMemo<SceneTrip | null>(
    () => (mappedTrip ? { option: mappedTrip, start, end } : null),
    [mappedTrip, start, end],
  );
  useSceneFields({
    trip: sceneTrip,
    selectedRoute: sceneTrip?.option.routeShortName ?? null,
    selectedBusId: null,
  });
  useSheetSnap(mappedTrip ? "half" : "full");

  const { desktop, snap } = useSheet();
  const layersInHeader = !layersOnMapColumn("/plan", desktop, snap);
  const headerLayers = useMemo(
    () => (layersInHeader ? <LayersToggleButton /> : null),
    [layersInHeader],
  );
  useSheetHeaderTools(headerLayers);

  const ferryHint =
    isReady(start) && isReady(end) ? ferryPlannerHint(start, end) : null;

  const noRouteDetail = phase === "no-route"
    ? tripPlanNoRouteDetail(
        noRouteReason,
        noStopsNearbyEnd,
        nearestOriginStop,
        nearestDestStop,
        nextService,
      )
    : null;

  const applyNearestDestinationStop = () => {
    if (!nearestDestStop || !isReady(start)) return;
    const label = titleCaseMtaLabel(nearestDestStop.stopName);
    setEnd({
      label,
      lat: nearestDestStop.lat,
      lon: nearestDestStop.lon,
    });
    setEndQuery(label);
    document.getElementById("trip-end")?.focus();
  };

  const applyNearestOriginStop = () => {
    if (!nearestOriginStop) return;
    const label = titleCaseMtaLabel(nearestOriginStop.stopName);
    setStart({
      label,
      lat: nearestOriginStop.lat,
      lon: nearestOriginStop.lon,
    });
    setStartQuery(label);
    document.getElementById("trip-start")?.focus();
  };

  return (
    <section class="plan-page plan-panel" aria-label="Trip planner">
      {offline ? (
        <div class="plan-banner-slot">
          <Banner>
            {lastPlanAt && options.length > 0
              ? `Offline · times from ${formatNyTime(lastPlanAt)}`
              : "Offline · trip planning needs a connection"}
          </Banner>
        </div>
      ) : null}
      {!scheduleReliable ? (
        <div class="plan-banner-slot">
          <Banner>
            Published schedules may be out of date; trip times from the timetable may be incomplete.
          </Banner>
        </div>
      ) : null}

      <div class="plan-search-surface" ref={surfaceRootRef}>
      <div class="plan-fields-bar">
        <div class="plan-fields-card">
          <div class="plan-field-from">
            <SearchField
              id="trip-start"
              label="From"
              value={startQuery}
              placeholder={locating && activeField !== "start" ? "Locating you…" : "Address, place or stop"}
              icon={<IconSearch />}
              focused={activeField === "start"}
              aria-busy={locating}
              listbox={listboxFor("start")}
              onInput={(value) => onFieldInput("start", value)}
              onFocus={() => setActiveField("start")}
              onBlur={onInputBlur("trip-start")}
              onKeyDown={(e) => onFieldKeyDown("start", e)}
            />
          </div>
          <div class="plan-field-to">
          <SearchField
            id="trip-end"
            label="To"
            value={endQuery}
            placeholder="Address or place"
            icon={<IconSearch />}
            focused={activeField === "end"}
            listbox={listboxFor("end")}
            onInput={(value) => onFieldInput("end", value)}
            onFocus={() => setActiveField("end")}
            onBlur={onInputBlur("trip-end")}
            onKeyDown={(e) => onFieldKeyDown("end", e)}
          />
          </div>
          <IconButton
            class="plan-swap-btn"
            label="Swap start and destination"
            onClick={swap}
          >
            <IconSwap />
          </IconButton>
          <div class="plan-locate-slot">
            <LocateButton
              label="Use my current location"
              locating={locating}
              onClick={() => void locateStart(null, "button")}
            />
          </div>
        </div>
      </div>

      <span class="sr-only" role="status" aria-live="polite">
        {currentResponse ? `${suggestions.length} ${suggestions.length === 1 ? "suggestion" : "suggestions"}` : ""}
      </span>
      <ul
        id={SUGGESTIONS_ID}
        class="plan-suggestions detail-list detail-list--card"
        role="listbox"
        aria-label={suggestionField === "start" ? "From suggestions" : "To suggestions"}
        hidden={!suggestions.length}
      >
        {suggestionField && suggestions.map((item, index) => (
          <li
            id={optionId(index)}
            key={item.kind === "stop" ? `stop-${item.stopId}` : `addr-${item.lat}-${item.lon}-${index}`}
            class="plan-suggestion detail-list__row"
            role="option"
            aria-selected={index === activeIndex}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => applySuggestion(suggestionField, item)}
          >
            {suggestionDisplayLabel(item)}
            {suggestionDetail(item) ? (
              <span class="plan-suggestion__detail">{suggestionDetail(item)}</span>
            ) : null}
          </li>
        ))}
      </ul>

      {lookup && !suggestionsPending && !suggestions.length ? (
        <p class="plan-hint" role="status">
          No matches
        </p>
      ) : null}
      </div>

      {phase === "idle" && !lookup && !endQuery.trim() && !suggestions.length ? (
        <p class="plan-hint">Type an address, a place like a store or hospital, or a stop.</p>
      ) : null}

      {ferryHint ? (
        <p class="plan-hint" role="status">
          {ferryHint}
        </p>
      ) : null}

      {phase === "no-route" ? (
        <StateBlock
          message="No direct SIM for this trip."
          detail={noRouteDetail}
          action={
            <div class="state-block__actions">
              <Button
                onClick={() => {
                  setPhase("idle");
                  document.getElementById("trip-end")?.focus();
                }}
              >
                Change destination
              </Button>
              {noRouteReason === "no_stops_nearby" &&
              noStopsNearbyEnd === "start" &&
              nearestOriginStop ? (
                <Button variant="secondary" onClick={applyNearestOriginStop}>
                  Try nearest SIM stop
                </Button>
              ) : nearestDestStop &&
                isReady(start) &&
                noRouteReason === "no_stops_nearby" &&
                noStopsNearbyEnd !== "start" ? (
                <Button variant="secondary" onClick={applyNearestDestinationStop}>
                  Try nearest SIM stop
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setPhase("idle");
                    document.getElementById("trip-start")?.focus();
                  }}
                >
                  Change start
                </Button>
              )}
            </div>
          }
        />
      ) : null}

      {phase === "error" ? (
        <StateBlock
          message="Couldn’t plan this trip."
          action={
            <Button onClick={() => void runPlan(start, end)}>
              Retry
            </Button>
          }
        />
      ) : null}

      {phase === "loading" || options.length > 0 ? (
        <div class="plan-results" role="list" aria-busy={phase === "loading"}>
          {phase === "loading" ? (
            <>
              <ResultCardSkeleton />
              <ResultCardSkeleton />
            </>
          ) : options.map((opt) => (
            <ResultCard
              key={`${opt.routeShortName}-${opt.boardStopId}-${opt.alightStopId}`}
              option={opt}
              selected={selected === opt}
              onSelect={() => setSelected(opt)}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}

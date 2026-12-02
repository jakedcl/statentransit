import { lazy, Suspense } from "preact/compat";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { ResultCard } from "../components/plan/ResultCard";
import { Banner } from "../components/ui/Banner";
import { IconButton } from "../components/ui/IconButton";
import { IconLocate, IconSearch, IconSwap } from "../components/ui/Icons";
import { SearchField } from "../components/ui/SearchField";
import { StateBlock } from "../components/ui/StateBlock";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import {
  fetchGeocodeSearch,
  fetchStopSuggestions,
  fetchTripPlan,
} from "../lib/api";
import { shortPlaceLabel, suggestionDisplayLabel } from "../lib/plan-labels";
import {
  mergeTripSuggestions,
  type TripPlannerSuggestion,
} from "../lib/trip-suggestions";
import { readCurrentPosition, resolvePlaceAt } from "../lib/trip-start-location";
import type { TripPlanOption } from "../lib/types";
import {
  readUserLocation,
  saveUserLocation,
  type StoredUserLocation,
} from "../lib/user-location";

const TripPlanMap = lazy(() => import("../components/TripPlanMap"));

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

export function TripPlannerPage() {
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
  const [noRouteDetail, setNoRouteDetail] = useState<string | null>(null);
  const [options, setOptions] = useState<TripPlanOption[]>([]);
  const [selected, setSelected] = useState<TripPlanOption | null>(null);
  const locationRequest = useRef(0);
  const planningRef = useRef(false);

  const locateStart = useCallback(async (
    stored: StoredUserLocation | null,
    source: "initial" | "destination-link" | "button",
  ) => {
    const request = ++locationRequest.current;
    const previousFocus = document.activeElement;
    setLocating(true);
    const position = stored ?? await readCurrentPosition()
      .then(({ coords }) => ({ lat: coords.latitude, lon: coords.longitude }))
      .catch(() => null);
    if (request !== locationRequest.current) return;

    const place = position ? await resolvePlaceAt(position.lat, position.lon) : null;
    if (request !== locationRequest.current) return;
    setLocating(false);

    if (position && place?.ok) {
      saveUserLocation(position.lat, position.lon);
      const label = shortPlaceLabel(place.label);
      setStart({ label, lat: position.lat, lon: position.lon });
      setStartQuery(label);
    }

    if (document.activeElement === previousFocus ||
      (source === "button" && document.activeElement === document.body)) {
      const focus = place?.ok || source === "destination-link" ? "end" : "start";
      document.getElementById(`trip-${focus}`)?.focus();
    }
  }, []);

  useEffect(() => {
    const fromDestinationLink = new URLSearchParams(window.location.search).get("to") === "1";
    if (fromDestinationLink) document.getElementById("trip-end")?.focus();
    void locateStart(readUserLocation(), fromDestinationLink ? "destination-link" : "initial");
    return () => { locationRequest.current += 1; };
  }, [locateStart]);

  useEffect(() => {
    if (!lookup) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const [stops, geo] = await Promise.all([
        fetchStopSuggestions(lookup.query),
        fetchGeocodeSearch(lookup.query),
      ]);
      if (!cancelled) {
        setResponse({ lookup, items: mergeTripSuggestions(lookup.query, stops, geo.results, 8) });
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [lookup]);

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

  const runPlan = useCallback(
  async (from: Endpoint, to: Endpoint) => {
      if (!isReady(from) || !isReady(to)) return;
      if (planningRef.current) return;
      planningRef.current = true;
      setPhase("loading");
      setNoRouteDetail(null);
      setSelected(null);
      setOptions([]);
      try {
        const payload = await fetchTripPlan(from.lat, from.lon, to.lat, to.lon);
        const sorted = [...payload.options]
          .sort(
            (a, b) =>
              (a.totalMinutesEstimate ?? Number.POSITIVE_INFINITY) -
              (b.totalMinutesEstimate ?? Number.POSITIVE_INFINITY),
          )
          .slice(0, MAX_OPTIONS);
        setOptions(sorted);
        if (sorted.length) {
          setSelected(sorted[0] ?? null);
          setPhase("results");
        } else {
          setPhase("no-route");
          const base =
            payload.message ?? payload.limits.note ?? "No good direct SIM route to this destination.";
          const near = payload.nearestDestinationStop;
          setNoRouteDetail(
            near
              ? `${base} Nearest SIM stop: ${near.stopName} (${near.walkMinutes} min walk) — ${near.routes.slice(0, 4).join(", ")}`
              : base,
          );
        }
      } catch {
        setPhase("error");
        setNoRouteDetail("Couldn’t plan this trip. Try again in a moment.");
      } finally {
        planningRef.current = false;
      }
    },
    [],
  );

  const applySuggestion = useCallback(
    (field: TripField, item: TripPlannerSuggestion) => {
      const label = suggestionDisplayLabel(item);
      const point = { label, lat: item.lat, lon: item.lon };
      const nextStart = field === "start" ? point : start;
      const nextEnd = field === "end" ? point : end;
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
      if (isReady(nextStart) && isReady(nextEnd)) {
        void runPlan(nextStart, nextEnd);
      }
    },
    [end, runPlan, start],
  );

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

  const onFieldBlur = () => {
    closeSuggestions();
    setActiveField(null);
  };

  const onFieldKeyDown = (
    field: TripField,
    e: { key: string; isComposing: boolean; preventDefault(): void },
  ) => {
    if (e.isComposing || lookup?.field !== field) return;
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
    if (isReady(start) && isReady(end)) void runPlan(end, start);
  };

  const showMap =
    selected && isReady(start) && isReady(end) && phase === "results";

  return (
    <div class="plan-shell">
      <section class="plan-page" aria-label="Trip planner">
        {offline ? (
          <div class="plan-banner-slot">
            <Banner>
              You’re offline — trip planning may not work until you’re back
              online.
            </Banner>
          </div>
        ) : null}

        <div class="plan-fields-bar">
          <div class="plan-fields">
            <SearchField
              id="trip-start"
              label="From"
              value={startQuery}
              placeholder={locating && activeField !== "start" ? "Locating you…" : "Address or bus stop"}
              icon={<IconLocate />}
              iconLabel="Use my current location"
              onIconClick={() => void locateStart(null, "button")}
              focused={activeField === "start"}
              aria-busy={locating}
              listbox={listboxFor("start")}
              onInput={(value) => onFieldInput("start", value)}
              onFocus={() => setActiveField("start")}
              onBlur={onFieldBlur}
              onKeyDown={(e) => onFieldKeyDown("start", e)}
            />

            <SearchField
              id="trip-end"
              label="To"
              value={endQuery}
              placeholder="Where to?"
              icon={<IconSearch />}
              focused={activeField === "end"}
              listbox={listboxFor("end")}
              onInput={(value) => onFieldInput("end", value)}
              onFocus={() => setActiveField("end")}
              onBlur={onFieldBlur}
              onKeyDown={(e) => onFieldKeyDown("end", e)}
            />
          </div>

          <div class="plan-swap">
            <IconButton
              label="Swap start and destination"
              onClick={swap}
            >
              <IconSwap />
            </IconButton>
          </div>
        </div>

        <span class="sr-only" role="status" aria-live="polite">
          {currentResponse ? `${suggestions.length} ${suggestions.length === 1 ? "suggestion" : "suggestions"}` : ""}
        </span>
        <ul
          id={SUGGESTIONS_ID}
          class="plan-suggestions"
          role="listbox"
          aria-label={suggestionField === "start" ? "From suggestions" : "To suggestions"}
          hidden={!suggestions.length}
        >
          {suggestionField && suggestions.map((item, index) => (
            <li
              id={optionId(index)}
              key={item.kind === "stop" ? `stop-${item.stopId}` : `addr-${item.lat}-${item.lon}-${index}`}
              class="plan-suggestion"
              role="option"
              aria-selected={index === activeIndex}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => applySuggestion(suggestionField, item)}
            >
              {suggestionDisplayLabel(item)}
            </li>
          ))}
        </ul>

        {phase === "loading" ? (
          <p class="plan-status" aria-live="polite">
            Planning your trip…
          </p>
        ) : null}

        {phase === "no-route" ? (
          <StateBlock
            message="No direct SIM for this trip."
            action={
              <button
                type="button"
                class="ui-btn ui-btn--secondary"
                onClick={() => {
                  setPhase("idle");
                  setNoRouteDetail(null);
                  document.getElementById("trip-start")?.focus();
                }}
              >
                Change start
              </button>
            }
          />
        ) : null}

        {phase === "error" && noRouteDetail ? (
          <StateBlock
            message={noRouteDetail}
            action={
              <button
                type="button"
                class="ui-btn ui-btn--secondary"
                onClick={() => {
                  if (isReady(start) && isReady(end)) {
                    void runPlan(start, end);
                  }
                }}
              >
                Retry
              </button>
            }
          />
        ) : null}

        {options.length > 0 ? (
          <div class="plan-results" role="list">
            {options.map((opt) => (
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

      {showMap ? (
        <Suspense
          fallback={
            <div class="plan-map-host" aria-busy="true">
              <p class="plan-status">Loading map…</p>
            </div>
          }
        >
          <TripPlanMap start={start} end={end} option={selected!} />
        </Suspense>
      ) : null}
    </div>
  );
}

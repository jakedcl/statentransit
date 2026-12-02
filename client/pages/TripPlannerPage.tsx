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
import {
  readCurrentPosition,
  resolvePlaceAt,
} from "../lib/trip-start-location";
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

type StartLocatePhase = "idle" | "loading" | "ready" | "denied";
type TripField = "start" | "end";
type TripSearch = { field: TripField; query: string };

const MAX_OPTIONS = 3;

export function TripPlannerPage() {
  const offline = useOnlineStatus();
  const [start, setStart] = useState<Endpoint>(emptyEndpoint());
  const [end, setEnd] = useState<Endpoint>(emptyEndpoint());
  const [startQuery, setStartQuery] = useState("");
  const [endQuery, setEndQuery] = useState("");
  const [startManual, setStartManual] = useState(false);
  const [startLocate, setStartLocate] = useState<StartLocatePhase>("idle");
  const [search, setSearch] = useState<TripSearch | null>(null);
  const [searchResult, setSearchResult] = useState<{
    search: TripSearch;
    items: TripPlannerSuggestion[];
  } | null>(null);
  const [activeField, setActiveField] = useState<TripField | null>(null);
  const [phase, setPhase] = useState<
    "idle" | "loading" | "error" | "results" | "no-route"
  >("idle");
  const [noRouteDetail, setNoRouteDetail] = useState<string | null>(null);
  const [options, setOptions] = useState<TripPlanOption[]>([]);
  const [selected, setSelected] = useState<TripPlanOption | null>(null);
  const locationRequest = useRef(0);
  const planRequest = useRef(0);

  const locateStart = useCallback(
    async (
      stored: StoredUserLocation | null,
      source: "mount" | "destination-link" | "locate-button",
    ) => {
      const request = ++locationRequest.current;
      const previousFocus = document.activeElement;
      const focusField = (field: TripField) => {
        // Disabling Locate while its request runs can move focus to the body.
        if (
          document.activeElement === previousFocus ||
          (source === "locate-button" && document.activeElement === document.body)
        ) {
          document.getElementById(`trip-${field}`)?.focus();
        }
      };

      setStartLocate("loading");
      setSearch((current) => (current?.field === "start" ? null : current));
      try {
        const { latitude: lat, longitude: lon } = stored
          ? { latitude: stored.lat, longitude: stored.lon }
          : (await readCurrentPosition()).coords;
        if (request !== locationRequest.current) return;
        const resolved = await resolvePlaceAt(lat, lon);
        if (request !== locationRequest.current) return;
        if (!resolved.ok) {
          setStartLocate("idle");
          if (source !== "destination-link") focusField("start");
          return;
        }
        saveUserLocation(lat, lon);
        const label = shortPlaceLabel(resolved.label);
        setStart({ label, lat, lon });
        setStartQuery(label);
        setStartManual(false);
        setStartLocate("ready");
        focusField("end");
      } catch {
        if (request !== locationRequest.current) return;
        setStartLocate("denied");
        setStart(emptyEndpoint());
        setStartQuery("");
        setStartManual(true);
        if (source !== "destination-link") focusField("start");
      }
    },
    [],
  );

  useEffect(() => {
    const fromDestinationLink = new URLSearchParams(window.location.search).get("to") === "1";
    if (fromDestinationLink) document.getElementById("trip-end")?.focus();
    void locateStart(readUserLocation(), fromDestinationLink ? "destination-link" : "mount");
    return () => {
      locationRequest.current += 1;
    };
  }, [locateStart]);

  useEffect(() => {
    if (!search || search.query.trim().length < 2) return;
    const { query } = search;
    let current = true;
    const timer = window.setTimeout(async () => {
      const [stops, geo] = await Promise.all([
        fetchStopSuggestions(query),
        fetchGeocodeSearch(query),
      ]);
      if (current) {
        setSearchResult({
          search,
          items: mergeTripSuggestions(query, stops, geo.results, 8),
        });
      }
    }, 250);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [search]);

  const suggestionField = search?.field;
  const suggestions = searchResult?.search === search ? searchResult.items : [];

  const runPlan = useCallback(
    async (from: Endpoint, to: Endpoint) => {
      const request = ++planRequest.current;
      setNoRouteDetail(null);
      setSelected(null);
      setOptions([]);
      if (!isReady(from) || !isReady(to)) {
        setPhase("idle");
        return;
      }
      setPhase("loading");
      try {
        const payload = await fetchTripPlan(from.lat, from.lon, to.lat, to.lon);
        if (request !== planRequest.current) return;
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
        if (request !== planRequest.current) return;
        setPhase("error");
        setNoRouteDetail("Couldn’t plan this trip. Try again in a moment.");
      }
    },
    [],
  );

  useEffect(() => {
    void runPlan(start, end);
    return () => {
      planRequest.current += 1;
    };
  }, [end, runPlan, start]);

  const applySuggestion = (field: TripField, item: TripPlannerSuggestion) => {
    const label = suggestionDisplayLabel(item);
    const point = { label, lat: item.lat, lon: item.lon };
    if (field === "start") {
      locationRequest.current += 1;
      setStart(point);
      setStartQuery(label);
      setStartManual(true);
      setStartLocate("idle");
    } else {
      setEnd(point);
      setEndQuery(label);
      if (!isReady(start)) document.getElementById("trip-end")?.blur();
    }
    setActiveField(null);
    setSearch(null);
  };

  const onFieldKeyDown = (
    field: TripField,
    e: { key: string; preventDefault(): void },
  ): void => {
    if (e.key !== "Enter" || !suggestions.length || suggestionField !== field) {
      return;
    }
    e.preventDefault();
    applySuggestion(field, suggestions[0]!);
  };

  const focusSearchField = (field: TripField) => {
    setActiveField(field);
    setSearch((current) => (current?.field === field ? current : null));
  };

  const swap = () => {
    const ns = end;
    const ne = start;
    locationRequest.current += 1;
    setSearch(null);
    setStart(ns);
    setEnd(ne);
    setStartQuery(ns.label);
    setEndQuery(ne.label);
    setStartManual(isReady(ns));
    setStartLocate("idle");
  };

  const startInputValue =
    startManual || activeField === "start"
      ? startQuery
      : startLocate === "loading"
        ? "Locating you…"
        : start.label || startQuery;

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
              value={startInputValue}
              placeholder="Address or bus stop"
              icon={<IconLocate />}
              iconLabel="Use my current location"
              onIconClick={() => void locateStart(null, "locate-button")}
              focused={activeField === "start"}
              aria-busy={startLocate === "loading"}
              onInput={(v) => {
                locationRequest.current += 1;
                setStartManual(true);
                setStartLocate("idle");
                setStartQuery(v);
                setStart(emptyEndpoint());
                setActiveField("start");
                setSearch({ field: "start", query: v });
              }}
              onFocus={() => {
                focusSearchField("start");
                if (!startManual && isReady(start)) {
                  setStartQuery(start.label);
                  setStartManual(true);
                }
              }}
              onKeyDown={(e) => onFieldKeyDown("start", e)}
            />

            <SearchField
              id="trip-end"
              label="To"
              value={endQuery}
              placeholder="Where to?"
              icon={<IconSearch />}
              focused={activeField === "end"}
              onInput={(v) => {
                setEndQuery(v);
                setEnd(emptyEndpoint());
                setActiveField("end");
                setSearch({ field: "end", query: v });
              }}
              onFocus={() => focusSearchField("end")}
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

        {suggestionField && suggestions.length ? (
          <ul class="plan-suggestions" role="listbox">
            {suggestions.map((item, index) => (
              <li
                key={
                  item.kind === "stop"
                    ? `stop-${item.stopId}`
                    : `addr-${item.lat}-${item.lon}-${index}`
                }
              >
                <button
                  type="button"
                  class="plan-suggestion"
                  role="option"
                  onClick={() => applySuggestion(suggestionField, item)}
                >
                  {suggestionDisplayLabel(item)}
                </button>
              </li>
            ))}
          </ul>
        ) : null}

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

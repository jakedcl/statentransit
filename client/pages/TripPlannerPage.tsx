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
import { locatedStartLabel, suggestionDisplayLabel } from "../lib/plan-labels";
import {
  mergeTripSuggestions,
  type TripPlannerSuggestion,
} from "../lib/trip-suggestions";
import {
  geolocationFailureMessage,
  readCurrentPosition,
  resolvePlaceAt,
} from "../lib/trip-start-location";
import type { TripPlanOption } from "../lib/types";
import { readUserLocation, saveUserLocation } from "../lib/user-location";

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

const MAX_OPTIONS = 3;

export function TripPlannerPage() {
  const offline = useOnlineStatus();
  const [start, setStart] = useState<Endpoint>(emptyEndpoint());
  const [end, setEnd] = useState<Endpoint>(emptyEndpoint());
  const [startQuery, setStartQuery] = useState("");
  const [endQuery, setEndQuery] = useState("");
  const [startManual, setStartManual] = useState(false);
  const [startLocate, setStartLocate] = useState<StartLocatePhase>("idle");
  const [suggestions, setSuggestions] = useState<TripPlannerSuggestion[]>([]);
  const [keyboardSuggestion, setKeyboardSuggestion] =
    useState<TripPlannerSuggestion | null>(null);
  const [suggestionsDismissed, setSuggestionsDismissed] = useState(false);
  const [activeField, setActiveField] = useState<"start" | "end" | null>(null);
  const [phase, setPhase] = useState<
    "idle" | "loading" | "error" | "results" | "no-route"
  >("idle");
  const [noRouteDetail, setNoRouteDetail] = useState<string | null>(null);
  const [options, setOptions] = useState<TripPlanOption[]>([]);
  const [selected, setSelected] = useState<TripPlanOption | null>(null);
  const [, setGeoWarning] = useState<string | null>(null);
  const planningRef = useRef(false);

  const applyLocatedStart = useCallback(async (lat: number, lon: number) => {
    setStartLocate("loading");
    const resolved = await resolvePlaceAt(lat, lon);
    if (!resolved.ok) {
      setStartLocate(resolved.reason === "permission" ? "denied" : "idle");
      if (resolved.reason === "permission") {
        setStart(emptyEndpoint());
        setStartQuery("");
        setStartManual(true);
        window.requestAnimationFrame(() => {
          document.getElementById("trip-start")?.focus();
        });
      }
      return;
    }
    saveUserLocation(lat, lon);
    const label = locatedStartLabel(resolved.label);
    setStart({ label, lat, lon });
    setStartQuery(label);
    setStartManual(false);
    setStartLocate("ready");
  }, []);

  const locateStart = useCallback(async () => {
    setStartLocate("loading");
    try {
      const pos = await readCurrentPosition();
      await applyLocatedStart(pos.coords.latitude, pos.coords.longitude);
    } catch (err) {
      setStartLocate("denied");
      setStart(emptyEndpoint());
      setStartQuery("");
      setStartManual(true);
      if (err instanceof GeolocationPositionError) {
        setGeoWarning(geolocationFailureMessage(err));
      } else {
        setGeoWarning(
          "This browser can’t share location. Type a start address.",
        );
      }
      window.requestAnimationFrame(() => {
        document.getElementById("trip-start")?.focus();
      });
    }
  }, [applyLocatedStart]);

  useEffect(() => {
    const stored = readUserLocation();
    if (stored) void applyLocatedStart(stored.lat, stored.lon);
    else void locateStart();
  }, [applyLocatedStart, locateStart]);

  useEffect(() => {
    window.requestAnimationFrame(() => {
      if (startLocate === "denied") {
        document.getElementById("trip-start")?.focus();
        return;
      }
      document.getElementById("trip-end")?.focus();
    });
  }, [startLocate]);

  useEffect(() => {
    const field =
      activeField ??
      (endQuery.trim().length >= 2
        ? "end"
        : startQuery.trim().length >= 2
          ? "start"
          : null);
    const q =
      field === "start" ? startQuery : field === "end" ? endQuery : "";
    if (q.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    const t = window.setTimeout(() => {
      void (async () => {
        const [stops, geo] = await Promise.all([
          fetchStopSuggestions(q),
          fetchGeocodeSearch(q),
        ]);
        const warn =
          geo.error === "forbidden"
            ? "Address lookup blocked. Use a stop name or my location."
            : geo.error === "rate_limited"
              ? geo.message
              : geo.error === "geocoder_unavailable" || geo.error === "network"
                ? geo.message
                : null;
        setGeoWarning(warn ?? null);
        setSuggestions(mergeTripSuggestions(q, stops, geo.results));
      })();
    }, 250);
    return () => window.clearTimeout(t);
  }, [startQuery, endQuery, activeField]);

  const suggestionField =
    activeField ??
    (endQuery.trim().length >= 2
      ? "end"
      : startQuery.trim().length >= 2
        ? "start"
        : null);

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
    (field: "start" | "end", item: TripPlannerSuggestion) => {
      const label = suggestionDisplayLabel(item);
      const point = { label, lat: item.lat, lon: item.lon };
      const nextStart = field === "start" ? point : start;
      const nextEnd = field === "end" ? point : end;
      if (field === "start") {
        setStart(point);
        setStartQuery(label);
        setStartManual(true);
        setStartLocate("idle");
      } else {
        setEnd(point);
        setEndQuery(label);
      }
      setActiveField(null);
      setSuggestions([]);
      if (isReady(nextStart) && isReady(nextEnd)) {
        void runPlan(nextStart, nextEnd);
      } else if (field === "end") {
        document.getElementById("trip-end")?.blur();
      }
    },
    [end, runPlan, start],
  );

  const onFieldKeyDown = (
    field: "start" | "end",
    e: { key: string; preventDefault(): void },
  ): void => {
    if (suggestionsDismissed || !suggestions.length || suggestionField !== field) return;
    const activeIndex = keyboardSuggestion ? suggestions.indexOf(keyboardSuggestion) : -1;
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp": {
        e.preventDefault();
        const last = suggestions.length - 1;
        const next = e.key === "ArrowDown"
          ? Math.min(activeIndex + 1, last)
          : Math.max(0, (activeIndex === -1 ? suggestions.length : activeIndex) - 1);
        setKeyboardSuggestion(suggestions[next]);
        break;
      }
      case "Enter":
        e.preventDefault();
        applySuggestion(field, suggestions[Math.max(0, activeIndex)]);
        break;
      case "Escape":
        e.preventDefault();
        setKeyboardSuggestion(null);
        setSuggestionsDismissed(true);
        break;
    }
  };

  const swap = () => {
    const ns = end;
    const ne = start;
    setStart(ns);
    setEnd(ne);
    setStartQuery(ns.label);
    setEndQuery(ne.label);
    setStartManual(isReady(ns));
    if (!isReady(ns)) setStartLocate("idle");
    if (isReady(ns) && isReady(ne)) void runPlan(ns, ne);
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
              onIconClick={() => void locateStart()}
              focused={activeField === "start"}
              aria-busy={startLocate === "loading"}
              readOnly={
                !startManual &&
                startLocate !== "idle" &&
                startLocate !== "denied"
              }
              onInput={(v) => {
                setSuggestionsDismissed(false);
                setStartManual(true);
                setStartLocate("idle");
                setStartQuery(v);
                setStart(emptyEndpoint());
                setActiveField("start");
              }}
              onFocus={() => {
                setActiveField("start");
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
              autoFocus={startLocate !== "denied"}
              onInput={(v) => {
                setSuggestionsDismissed(false);
                setEndQuery(v);
                setEnd(emptyEndpoint());
                setActiveField("end");
              }}
              onFocus={() => setActiveField("end")}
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

        {suggestionField && suggestions.length && !suggestionsDismissed ? (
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
                  aria-selected={keyboardSuggestion === item}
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

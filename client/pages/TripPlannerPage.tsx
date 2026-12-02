import { lazy, Suspense } from "preact/compat";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { Banner } from "../components/ui/Banner";
import { RouteBadge } from "../components/ui/RouteBadge";
import { IconLocate } from "../components/ui/Icons";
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
  geolocationFailureMessage,
  readCurrentPosition,
  resolvePlaceAt,
} from "../lib/trip-start-location";
import { titleCaseMtaLabel } from "../lib/mta-label";
import type { TripPlanOption } from "../lib/types";
import { readUserLocation, saveUserLocation } from "../lib/user-location";
import { Link } from "wouter";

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
  const [activeField, setActiveField] = useState<"start" | "end" | null>(null);
  const [phase, setPhase] = useState<
    "idle" | "loading" | "error" | "results" | "no-route"
  >("idle");
  const [noRouteDetail, setNoRouteDetail] = useState<string | null>(null);
  const [options, setOptions] = useState<TripPlanOption[]>([]);
  const [selected, setSelected] = useState<TripPlanOption | null>(null);
  const [geoWarning, setGeoWarning] = useState<string | null>(null);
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
    const label = shortPlaceLabel(resolved.label);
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
        setSuggestions(mergeTripSuggestions(q, stops, geo.results, 8));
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
        const sorted = payload.options.slice(0, MAX_OPTIONS);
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
    if (
      e.key !== "Enter" ||
      !suggestions.length ||
      (activeField !== field && suggestionField !== field)
    ) {
      return;
    }
    e.preventDefault();
    applySuggestion(field, suggestions[0]!);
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

  const onPlan = () => {
    if (!isReady(start) || !isReady(end)) {
      setNoRouteDetail(
        "Pick a start and destination (type, stop name, or locate pin).",
      );
      setPhase("idle");
      return;
    }
    void runPlan(start, end);
  };

  const statusMessage =
    phase === "no-route" || phase === "error" ? noRouteDetail : null;

  return (
    <section class="trip-planner" aria-labelledby="trip-planner-title">
      {offline ? (
        <div class="trip-offline-banner">
          <Banner>
            You’re offline — trip planning may not work until you’re back
            online.
          </Banner>
        </div>
      ) : null}

      <h2 id="trip-planner-title" class="trip-planner-title">
        SIM trip planner
      </h2>
      <p class="trip-planner-lede">
        Direct SIM express only — no transfers. Waits use live buses, not a
        timetable.
      </p>

      <div class="trip-field">
        <label class="trip-label" for="trip-start">
          Start
        </label>
        <div class="trip-start-row">
          <input
            id="trip-start"
            class="trip-input"
            value={startInputValue}
            readOnly={
              !startManual &&
              startLocate !== "idle" &&
              startLocate !== "denied"
            }
            aria-busy={startLocate === "loading"}
            onInput={(e) => {
              setStartManual(true);
              setStartLocate("idle");
              setStartQuery((e.target as HTMLInputElement).value);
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
            placeholder="Address or bus stop"
            autocomplete="off"
          />
          <button
            type="button"
            class="trip-locate-pin"
            aria-label="Use my current location"
            disabled={startLocate === "loading"}
            onClick={() => void locateStart()}
          >
            <IconLocate />
          </button>
        </div>
      </div>

      <div class="trip-swap-row">
        <button
          type="button"
          class="btn-pill-chunky trip-swap-btn"
          onClick={swap}
          aria-label="Swap start and destination"
        >
          ⇅ Swap
        </button>
      </div>

      <div class="trip-field">
        <label class="trip-label" for="trip-end">
          Destination
        </label>
        <input
          id="trip-end"
          class="trip-input"
          value={endQuery}
          onInput={(e) => {
            setEndQuery((e.target as HTMLInputElement).value);
            setEnd(emptyEndpoint());
            setActiveField("end");
          }}
          onFocus={() => setActiveField("end")}
          onKeyDown={(e) => onFieldKeyDown("end", e)}
          placeholder="Address or bus stop"
          autocomplete="off"
        />
      </div>

      {suggestionField && suggestions.length ? (
        <ul class="trip-suggestions" role="listbox">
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
                class="trip-suggestion"
                role="option"
                onClick={() => applySuggestion(suggestionField, item)}
              >
                {item.kind === "stop" ? (
                  <span class="trip-suggestion-tag">Stop</span>
                ) : null}
                {suggestionDisplayLabel(item)}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {geoWarning ? <p class="state-friendly">{geoWarning}</p> : null}

      <button
        type="button"
        class="btn-chunky btn-chunky--primary trip-plan-btn"
        onClick={onPlan}
        disabled={phase === "loading"}
      >
        {phase === "loading" ? "Planning…" : "Plan trip"}
      </button>

      {statusMessage ? (
        <p class="state-friendly trip-error" role="alert">
          {statusMessage}
        </p>
      ) : null}

      {options.length > 0 ? (
        <div class="trip-results" role="list">
          {options.map((opt) => (
            <div
              key={`${opt.routeShortName}-${opt.boardStopId}-${opt.alightStopId}`}
              class={`trip-card${selected === opt ? " trip-card--selected" : ""}`}
              role="listitem"
            >
              <button
                type="button"
                class="trip-card-hit"
                onClick={() => setSelected(opt)}
                aria-pressed={selected === opt}
              >
                <RouteBadge route={opt.routeShortName} />
                <div class="trip-card-body">
                  <p>
                    <strong>Board</strong>{" "}
                    {titleCaseMtaLabel(opt.boardStopName)} · {opt.walkToMinutes}{" "}
                    min walk
                  </p>
                  <p>
                    <strong>Next</strong>{" "}
                    {opt.waitMinutes != null
                      ? `${Math.round(opt.waitMinutes)} min`
                      : "— live feed"}
                    {opt.nextArrivals[0]?.destinationName
                      ? ` · ${titleCaseMtaLabel(opt.nextArrivals[0].destinationName)}`
                      : ""}
                  </p>
                  <p>
                    <strong>Exit</strong>{" "}
                    {titleCaseMtaLabel(opt.alightStopName)} ·{" "}
                    {opt.walkFromMinutes} min walk · ~{opt.rideMinutesEstimate}{" "}
                    min ride
                  </p>
                  {opt.totalMinutesEstimate != null ? (
                    <p class="trip-card-total">
                      ~{Math.round(opt.totalMinutesEstimate)} min door-to-door
                    </p>
                  ) : null}
                </div>
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {showMap ? (
        <Suspense fallback={<p class="state-friendly">Loading map…</p>}>
          <TripPlanMap start={start} end={end} option={selected!} />
        </Suspense>
      ) : null}

      <p class="trip-footnote">
        <Link href="/">Back to arrivals</Link>
      </p>
    </section>
  );
}
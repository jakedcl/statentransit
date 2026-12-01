import { lazy, Suspense } from "preact/compat";
import { useCallback, useEffect, useState } from "preact/hooks";
import {
  fetchGeocodeSearch,
  fetchStopSuggestions,
  fetchTripPlan,
} from "../lib/api";
import {
  mergeTripSuggestions,
  suggestionPrimaryLabel,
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

export function TripPlannerPage() {
  const [start, setStart] = useState<Endpoint>(emptyEndpoint());
  const [end, setEnd] = useState<Endpoint>(emptyEndpoint());
  const [startQuery, setStartQuery] = useState("");
  const [endQuery, setEndQuery] = useState("");
  const [startManual, setStartManual] = useState(false);
  const [startLocate, setStartLocate] = useState<StartLocatePhase>("idle");
  const [startLocateMessage, setStartLocateMessage] = useState<string | null>(
    null,
  );
  const [suggestions, setSuggestions] = useState<TripPlannerSuggestion[]>([]);
  const [activeField, setActiveField] = useState<"start" | "end" | null>(
    null,
  );
  const [phase, setPhase] = useState<
    "idle" | "loading" | "error" | "results"
  >("idle");
  const [error, setError] = useState<string | null>(null);
  const [options, setOptions] = useState<TripPlanOption[]>([]);
  const [selected, setSelected] = useState<TripPlanOption | null>(null);
  const [geoWarning, setGeoWarning] = useState<string | null>(null);

  const applyLocatedStart = useCallback(
    async (lat: number, lon: number) => {
      setStartLocate("loading");
      setStartLocateMessage(null);
      const resolved = await resolvePlaceAt(lat, lon);
      if (!resolved.ok) {
        setStartLocate(resolved.reason === "permission" ? "denied" : "idle");
        setStartLocateMessage(resolved.message);
        return;
      }
      saveUserLocation(lat, lon);
      setStart({ label: resolved.label, lat, lon });
      setStartQuery(resolved.label);
      setStartManual(false);
      setStartLocate("ready");
    },
    [],
  );

  const locateStart = useCallback(async () => {
    setStartLocate("loading");
    setStartLocateMessage(null);
    try {
      const pos = await readCurrentPosition();
      await applyLocatedStart(pos.coords.latitude, pos.coords.longitude);
    } catch (err) {
      setStartLocate("denied");
      if (err instanceof GeolocationPositionError) {
        setStartLocateMessage(geolocationFailureMessage(err));
      } else {
        setStartLocateMessage(
          "This browser can’t share location. Type a start address.",
        );
      }
    }
  }, [applyLocatedStart]);

  useEffect(() => {
    const stored = readUserLocation();
    if (stored) void applyLocatedStart(stored.lat, stored.lon);
    else void locateStart();
    // Auto-locate once on entry; pin re-triggers locateStart.
  }, []);

  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    if (qs.get("to") !== "1") return;
    setActiveField("end");
    window.requestAnimationFrame(() => {
      document.getElementById("trip-end")?.focus();
    });
  }, []);

  useEffect(() => {
    const q =
      activeField === "start"
        ? startQuery
        : activeField === "end"
          ? endQuery
          : "";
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
        setSuggestions(mergeTripSuggestions(q, stops, geo.results, 6));
      })();
    }, 250);
    return () => window.clearTimeout(t);
  }, [startQuery, endQuery, activeField]);

  const applySuggestion = (
    field: "start" | "end",
    item: TripPlannerSuggestion,
  ) => {
    const label = suggestionPrimaryLabel(item);
    const point = { label, lat: item.lat, lon: item.lon };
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
  };

  const onPlan = () => {
    const stored = !isReady(start) ? readUserLocation() : null;
    if (!isReady(start) && stored) {
      void applyLocatedStart(stored.lat, stored.lon);
    }
    if (!isReady(start) || !isReady(end)) {
      setError("Pick a start and destination (type a place, stop name, or use location).");
      return;
    }
    setError(null);
    setPhase("loading");
    setSelected(null);
    void fetchTripPlan(start.lat, start.lon, end.lat, end.lon)
      .then((payload) => {
        setOptions(payload.options);
        setPhase(payload.options.length ? "results" : "idle");
        if (!payload.options.length) {
          const base =
            payload.message ??
            payload.limits.note ??
            "No good direct SIM route to this destination";
          const near = payload.nearestDestinationStop;
          setError(
            near
              ? `${base} Nearest SIM stop: ${near.stopName} (${near.walkMinutes} min walk) — ${near.routes.slice(0, 4).join(", ")}`
              : base,
          );
        }
      })
      .catch(() => {
        setPhase("error");
        setError("Couldn’t plan this trip. Try again in a moment.");
      });
  };

  const startInputValue =
    startManual || activeField === "start"
      ? startQuery
      : startLocate === "loading"
        ? "Locating you…"
        : start.label || startQuery;

  return (
    <section class="trip-planner" aria-labelledby="trip-planner-title">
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
        <div class="trip-input-wrap">
          <input
            id="trip-start"
            class="trip-input trip-input--with-pin"
            value={startInputValue}
            onInput={(e) => {
              const v = (e.target as HTMLInputElement).value;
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
            placeholder="Address, bus stop, or use location"
            autocomplete="off"
            aria-busy={startLocate === "loading"}
          />
          <button
            type="button"
            class="trip-pin-btn"
            aria-label="Use my current location"
            title="Use my location"
            disabled={startLocate === "loading"}
            onClick={() => void locateStart()}
          >
            {startLocate === "loading" ? "…" : "📍"}
          </button>
        </div>
        {startLocate === "loading" && !startManual ? (
          <p class="trip-locate-hint">Finding your area…</p>
        ) : null}
        {startLocateMessage ? (
          <p class="state-friendly trip-locate-hint">{startLocateMessage}</p>
        ) : null}
      </div>

      <div class="trip-swap-row">
        <button
          type="button"
          class="btn-chunky btn-chunky--ghost btn-pill-chunky trip-swap-btn"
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
            setActiveField("end");
          }}
          onFocus={() => setActiveField("end")}
          placeholder="Address or bus stop"
          autocomplete="off"
        />
      </div>

      {activeField && suggestions.length ? (
        <ul class="trip-suggestions" role="listbox">
          {suggestions.map((item) => (
            <li
              key={
                item.kind === "stop"
                  ? `stop-${item.stopId}`
                  : `addr-${item.label}`
              }
            >
              <button
                type="button"
                class="trip-suggestion"
                onClick={() => applySuggestion(activeField, item)}
              >
                <span class="trip-suggestion-row">
                  <span class="trip-suggestion-tag">
                    {item.kind === "stop" ? "Stop" : "Address"}
                  </span>
                  <span class="trip-suggestion-main">
                    {suggestionPrimaryLabel(item)}
                  </span>
                </span>
                {item.kind === "stop" && item.routes?.length ? (
                  <span class="trip-suggestion-meta">
                    {item.routes.slice(0, 6).join(" · ")}
                  </span>
                ) : null}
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

      {error ? <p class="state-friendly trip-error">{error}</p> : null}

      {options.length ? (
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
              >
                <span class="route-pill">{opt.routeShortName}</span>
                <div class="trip-card-body">
                  <p>
                    <strong>Board</strong> {opt.boardStopName} ·{" "}
                    {opt.walkToMinutes} min walk
                  </p>
                  <p>
                    <strong>Next</strong>{" "}
                    {opt.waitMinutes != null
                      ? `${Math.round(opt.waitMinutes)} min`
                      : "— live feed"}
                    {opt.nextArrivals[0]?.destinationName
                      ? ` · ${opt.nextArrivals[0].destinationName}`
                      : ""}
                  </p>
                  <p>
                    <strong>Alight</strong> {opt.alightStopName} ·{" "}
                    {opt.walkFromMinutes} min walk
                  </p>
                  <p>
                    <strong>Ride</strong>{" "}
                    {opt.stopCount != null
                      ? `${opt.stopCount} stops · ~${opt.rideMinutesEstimate} min`
                      : `~${opt.rideMinutesEstimate} min`}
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

      {selected && isReady(start) && isReady(end) ? (
        <Suspense fallback={<p class="state-friendly">Loading map…</p>}>
          <TripPlanMap start={start} end={end} option={selected} />
        </Suspense>
      ) : null}

      <p class="trip-footnote">
        <a href="/">Back to arrivals</a>
      </p>
    </section>
  );
}
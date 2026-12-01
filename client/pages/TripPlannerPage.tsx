import { lazy, Suspense } from "preact/compat";
import { useEffect, useState } from "preact/hooks";
import {
  fetchGeocodeSearch,
  fetchStopSuggestions,
  fetchTripPlan,
} from "../lib/api";
import type { GeocodeResult, StopSuggestion, TripPlanOption } from "../lib/types";
import { readUserLocation } from "../lib/user-location";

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

export function TripPlannerPage() {
  const [start, setStart] = useState<Endpoint>(emptyEndpoint());
  const [end, setEnd] = useState<Endpoint>(emptyEndpoint());
  const [startQuery, setStartQuery] = useState("");
  const [endQuery, setEndQuery] = useState("");
  const [suggestions, setSuggestions] = useState<
    Array<GeocodeResult | (StopSuggestion & { source: "stop" })>
  >([]);
  const [activeField, setActiveField] = useState<"start" | "end" | null>(null);
  const [phase, setPhase] = useState<
    "idle" | "loading" | "error" | "results"
  >("idle");
  const [error, setError] = useState<string | null>(null);
  const [options, setOptions] = useState<TripPlanOption[]>([]);
  const [selected, setSelected] = useState<TripPlanOption | null>(null);
  const [geoWarning, setGeoWarning] = useState<string | null>(null);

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
        const merged = [
          ...stops.map((s) => ({ ...s, source: "stop" as const })),
          ...geo.results,
        ];
        setSuggestions(merged.slice(0, 10));
      })();
    }, 250);
    return () => window.clearTimeout(t);
  }, [startQuery, endQuery, activeField]);

  const applySuggestion = (
    field: "start" | "end",
    item: GeocodeResult | (StopSuggestion & { source: "stop" }),
  ) => {
    const point = {
      label: "source" in item ? item.name : item.label,
      lat: item.lat,
      lon: item.lon,
    };
    if (field === "start") {
      setStart(point);
      setStartQuery(point.label);
    } else {
      setEnd(point);
      setEndQuery(point.label);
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
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      setError("This browser can’t share location.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setStart({
          label: "My location",
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
        });
        setStartQuery("My location");
      },
      () => setError("Couldn’t read GPS. Try again with location enabled."),
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };

  const onPlan = () => {
    const stored = !isReady(start) ? readUserLocation() : null;
    if (!isReady(start) && stored) {
    setStart({
      label: "My location",
      lat: stored.lat,
      lon: stored.lon,
    });
  }
    if (!isReady(start) || !isReady(end)) {
      setError("Pick a start and destination (type, stop name, or my location).");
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
          setError(
            payload.limits.note ??
              "No SIM express trips within ½ mile of both ends while routes are running.",
          );
        }
      })
      .catch(() => {
        setPhase("error");
        setError("Couldn’t plan this trip. Try again in a moment.");
      });
  };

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
        <input
          id="trip-start"
          class="trip-input"
          value={startQuery}
          onInput={(e) => {
            setStartQuery((e.target as HTMLInputElement).value);
            setActiveField("start");
          }}
          onFocus={() => setActiveField("start")}
          placeholder="Address or bus stop"
          autocomplete="off"
        />
        <button
          type="button"
          class="btn-chunky btn-chunky--ghost trip-locate-btn"
          onClick={useMyLocation}
        >
          Use my location
        </button>
      </div>

      <div class="trip-swap-row">
        <button
          type="button"
          class="btn-chunky btn-chunky--ghost trip-swap-btn"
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
          {suggestions.map((item, i) => (
            <li key={`${i}-${"source" in item ? item.stopId : item.label}`}>
              <button
                type="button"
                class="trip-suggestion"
                onClick={() => applySuggestion(activeField, item)}
              >
                {"source" in item ? (
                  <span class="trip-suggestion-tag">Stop</span>
                ) : null}
                {"source" in item ? item.name : item.label}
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
                    <strong>Exit</strong> {opt.alightStopName} ·{" "}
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
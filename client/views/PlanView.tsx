import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useSearch } from "wouter";
import type { Trip } from "@planner";
import { TripCard, TripCardSkeleton } from "../components/plan/TripCard";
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
import { useTripVehicles } from "../hooks/useTripVehicles";
import { useAdaptivePolling } from "../hooks/useAdaptivePolling";
import {
  fetchGtfsGeoBundle,
  fetchHealth,
  loadedGtfsGeoBundle,
} from "../lib/api";
import { focusSuggestions, walkHintText } from "../lib/focus-suggestions";
import { useTripSuggestionSearch } from "../lib/location-picker-suggestions";
import {
  clearRecentPlaces,
  readRecentPlaces,
  rememberRecentPlace,
} from "../lib/recent-places";
import { readSavedStops } from "../lib/saved-stops";
import { isInSimServiceArea } from "@config/sim-service-area";
import {
  mapDiagnosis,
  tripPlanNoRouteDetail,
} from "@config/trip-plan-messages";
import { ferryPlannerHint } from "@config/multimodal-hubs";
import { spin, tradePlaces } from "../lib/motion";
import { titleCaseMtaLabel } from "../lib/mta-label";
import { locatedStartLabel, suggestionDetail, suggestionDisplayLabel } from "../lib/plan-labels";
import {
  type PlannerSuggestionContext,
  type TripPlannerSuggestion,
} from "../lib/trip-suggestions";
import { readCurrentPosition, resolvePlaceAt } from "../lib/trip-start-location";
import { PLAN_REFRESH_MS, planUsesLive, runPlan, shouldPollPlan } from "../lib/plan-run";
import { coverageDate, nyInputValue, parseNyInput } from "../lib/schedule-clock";
import { SchedulePicker } from "../shell/SchedulePicker";
import { rideView } from "../lib/plan-trip";
import {
  parsePlanSearch,
  replacePlanUrl,
  type PlanUrlPlace,
  type PlanUrlState,
} from "../lib/plan-url";
import type { NearestScopedStop } from "../lib/types";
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

type PlanMemory = {
  key: string;
  start: Endpoint;
  end: Endpoint;
  startIsMe: boolean;
  trips: Trip[];
  selectedId: string | null;
  phase: "idle" | "loading" | "error" | "results" | "no-route";
  lastPlanAt: string | null;
  staleTimesAt: string | null;
  nextService: string | null;
  nextServiceAt: string | null;
  leaveAt: string | null;
  noRouteReason: "not_running" | "no_stops_nearby" | "schedule_unavailable" | undefined;
  nearestOriginStop: NearestScopedStop | null;
  nearestDestStop: NearestScopedStop | null;
  noStopsNearbyEnd: NoStopsNearbyEnd | undefined;
  walkOnly: number | null;
  samePlace: boolean;
};

/** Last finished plan, so Back from a stop can show the cards immediately. */
let planMemory: PlanMemory | null = null;

function planMemoryKey(search: string): string {
  const parsed = parsePlanSearch(search);
  return `${parsed.from ? JSON.stringify(parsed.from) : ""}|${parsed.to ? JSON.stringify(parsed.to) : ""}|${parsed.at ?? ""}`;
}

function leavingLabel(at: Date): string {
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
  }).format(at);
  return `Leaving ${weekday} ${formatNyTime(at.toISOString())}`;
}

function planTimeProblem(
  date: Date,
  start?: string,
  end?: string,
  now = Date.now(),
): string | null {
  if (date.getTime() < now) return "That time has passed. Showing trips for now.";
  const day = nyInputValue(date).slice(0, 10);
  if ((start && day < start) || (end && day > end)) {
    return "That time is outside the schedule. Showing trips for now.";
  }
  return null;
}

function placeFromEndpoint(point: Endpoint, asMe: boolean): PlanUrlPlace | null {
  if (asMe && isReady(point)) return { kind: "me" };
  if (!isReady(point)) return null;
  return { kind: "point", lat: point.lat, lon: point.lon, label: point.label };
}

export function PlanView() {
  const offline = useOnlineStatus();
  const search = useSearch();
  const restored = planMemory && planMemoryKey(search) === planMemory.key ? planMemory : null;
  const [start, setStart] = useState<Endpoint>(restored?.start ?? emptyEndpoint());
  const [end, setEnd] = useState<Endpoint>(restored?.end ?? emptyEndpoint());
  const [startQuery, setStartQuery] = useState(restored?.start.label ?? "");
  const [endQuery, setEndQuery] = useState(restored?.end.label ?? "");
  const [startIsMe, setStartIsMe] = useState(restored?.startIsMe ?? false);
  const [locating, setLocating] = useState(false);
  const [activeField, setActiveField] = useState<TripField | null>(null);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [phase, setPhase] = useState<
    "idle" | "loading" | "error" | "results" | "no-route"
  >(restored?.phase ?? "idle");
  const [trips, setTrips] = useState<Trip[]>(restored?.trips ?? []);
  const [selectedId, setSelectedId] = useState<string | null>(
    restored?.selectedId ?? parsePlanSearch(search).trip,
  );
  const [lastPlanAt, setLastPlanAt] = useState<string | null>(restored?.lastPlanAt ?? null);
  const [staleTimesAt, setStaleTimesAt] = useState<string | null>(restored?.staleTimesAt ?? null);
  const [statusNote, setStatusNote] = useState("");
  const [nextService, setNextService] = useState<string | null>(restored?.nextService ?? null);
  const [nextServiceAt, setNextServiceAt] = useState<string | null>(restored?.nextServiceAt ?? null);
  const [leaveAt, setLeaveAt] = useState<Date | null>(() => {
    if (restored?.leaveAt) return parseNyInput(restored.leaveAt);
    const raw = parsePlanSearch(search).at;
    const parsedAt = raw ? parseNyInput(raw) : null;
    if (!parsedAt || parsedAt.getTime() < Date.now()) return null;
    return parsedAt;
  });
  const [timeNote, setTimeNote] = useState(() => {
    if (restored) return "";
    const raw = parsePlanSearch(search).at;
    if (!raw) return "";
    const parsedAt = parseNyInput(raw);
    if (!parsedAt || parsedAt.getTime() < Date.now()) {
      return "That time has passed. Showing trips for now.";
    }
    return "";
  });
  const [pickerOpen, setPickerOpen] = useState(false);
  const [coverage, setCoverage] = useState<{ start?: string; end?: string }>({});
  const leaveAtRef = useRef<Date | null>(leaveAt);
  leaveAtRef.current = leaveAt;
  const timeButtonRef = useRef<HTMLButtonElement>(null);
  const [noRouteReason, setNoRouteReason] = useState<
    "not_running" | "no_stops_nearby" | "schedule_unavailable" | undefined
  >(restored?.noRouteReason);
  const [nearestOriginStop, setNearestOriginStop] = useState<NearestScopedStop | null>(
    restored?.nearestOriginStop ?? null,
  );
  const [nearestDestStop, setNearestDestStop] = useState<NearestScopedStop | null>(
    restored?.nearestDestStop ?? null,
  );
  const [noStopsNearbyEnd, setNoStopsNearbyEnd] = useState<NoStopsNearbyEnd | undefined>(
    restored?.noStopsNearbyEnd,
  );
  const restoredPlan = useRef(Boolean(restored));
  const skipForcedSnap = useRef(Boolean(restored));
  const memoryKey = useRef(planMemoryKey(search));
  const urlReady = useRef(false);
  const [focusField, setFocusField] = useState<TripField | null>(null);
  const [recentPlaces, setRecentPlaces] = useState(readRecentPlaces);
  const [walkOnly, setWalkOnly] = useState<number | null>(restored?.walkOnly ?? null);
  const [samePlace, setSamePlace] = useState(restored?.samePlace ?? false);
  const [geoTick, setGeoTick] = useState(0);
  const [scheduleReliable, setScheduleReliable] = useState(true);
  const locationRequest = useRef(0);
  const planRequest = useRef(0);
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selectedId;
  const tripsRef = useRef<Trip[]>([]);
  tripsRef.current = trips;
  const lastPlanAtRef = useRef<string | null>(null);
  lastPlanAtRef.current = lastPlanAt;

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
      setStartIsMe(!(stored && isCustomUserLocation(stored)));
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
    if (loadedGtfsGeoBundle()) return;
    void fetchGtfsGeoBundle().then(() => setGeoTick((n) => n + 1)).catch(() => undefined);
  }, []);

  useEffect(() => {
    void fetchHealth()
      .then((h) => {
        setScheduleReliable(h.scheduleReliable !== false);
        setCoverage({
          start: coverageDate(h.scheduleCoverageStart),
          end: coverageDate(h.scheduleCoverageEnd),
        });
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!leaveAt) return;
    const problem = planTimeProblem(leaveAt, coverage.start, coverage.end);
    if (!problem || problem.startsWith("That time has passed")) return;
    setLeaveAt(null);
    setTimeNote(problem);
  }, [coverage, leaveAt]);

  useEffect(() => {
    const parsed = parsePlanSearch(search);
    if (parsed.focusTo) document.getElementById("trip-end")?.focus();

    if (parsed.to?.kind === "point") {
      setEnd({ label: parsed.to.label, lat: parsed.to.lat, lon: parsed.to.lon });
      setEndQuery(parsed.to.label);
    }
    if (parsed.trip) setSelectedId(parsed.trip);

    if (parsed.from?.kind === "point") {
      setStart({ label: parsed.from.label, lat: parsed.from.lat, lon: parsed.from.lon });
      setStartQuery(parsed.from.label);
      setStartIsMe(false);
      urlReady.current = true;
      return () => {
        locationRequest.current += 1;
      };
    }

    if (restoredPlan.current && isReady(start)) {
      urlReady.current = true;
      return () => {
        locationRequest.current += 1;
      };
    }

    const stored = readUserLocation();
    const storedTripStart =
      parsed.from?.kind === "me" ? null : storedLocationPrefillsTripStart(stored) ? stored : null;
    if (storedTripStart) {
      const label = storedTripStart.label?.trim() || "Picked spot";
      setStart({ label, lat: storedTripStart.lat, lon: storedTripStart.lon });
      setStartQuery(label);
      setStartIsMe(false);
      urlReady.current = true;
      return () => {
        locationRequest.current += 1;
      };
    }
    void locateStart(
      parsed.from?.kind === "me" ? null : storedLocationForTripPlannerLocate(stored),
      parsed.focusTo ? "destination-link" : "initial",
    ).then(() => {
      urlReady.current = true;
    });
    return () => {
      locationRequest.current += 1;
    };
    // Apply the opened link once. Later query edits are written by this page.
  }, [locateStart]);

  const suggestionContext = useMemo<PlannerSuggestionContext>(() => {
    const field = lookup?.field ?? focusField;
    if (!field) return {};
    const origin =
      field === "end" && isReady(start)
        ? { lat: start.lat, lon: start.lon }
        : field === "start" && isReady(end)
          ? { lat: end.lat, lon: end.lon }
          : null;
    return { field, origin };
  }, [lookup?.field, focusField, start.lat, start.lon, end.lat, end.lon]);

  const suggestionSearch = useTripSuggestionSearch(
    lookup?.query ?? "",
    Boolean(lookup),
    suggestionContext,
  );
  const suggestionsPending = suggestionSearch.pending;

  const localSuggestions = useMemo(() => {
    if (!focusField || lookup) return [];
    const query = (focusField === "start" ? startQuery : endQuery).trim();
    if (query.length >= 2) return [];
    const geo = loadedGtfsGeoBundle();
    const saved = readSavedStops().flatMap((stop) => {
      const row = geo?.stops[stop.stopId];
      if (!row) return [];
      return [{
        stopId: stop.stopId,
        name: titleCaseMtaLabel(row.name || stop.name),
        lat: row.lat,
        lon: row.lon,
      }];
    });
    const otherPoint = focusField === "end" ? start : end;
    return focusSuggestions({
      field: focusField,
      query,
      other: isReady(otherPoint) ? { lat: otherPoint.lat, lon: otherPoint.lon } : null,
      recents: recentPlaces,
      saved,
    });
  }, [focusField, lookup, startQuery, endQuery, start, end, recentPlaces, geoTick]);

  const suggestions = lookup ? suggestionSearch.items : localSuggestions;
  const suggestionField = lookup?.field ?? (localSuggestions.length ? focusField : null) ?? undefined;
  const optionId = (index: number) => `${SUGGESTIONS_ID}-${index}`;
  const listboxFor = (field: TripField) => {
    const expanded = suggestionField === field && suggestions.length > 0;
    return {
      id: SUGGESTIONS_ID,
      expanded,
      activeOptionId: expanded && activeIndex >= 0 ? optionId(activeIndex) : undefined,
    };
  };

  const applyPlan = useCallback((
    result: Awaited<ReturnType<typeof runPlan>>,
    background: boolean,
  ) => {
    const mapped = mapDiagnosis(result.diagnosis, result.scheduleUnavailable);
    const nextTrips = result.plan.trips;
    const previousId = selectedIdRef.current ?? parsePlanSearch(window.location.search).trip;
    const kept = previousId ? nextTrips.find((trip) => trip.id === previousId) : null;
    const nextSelected = kept ?? nextTrips[0] ?? null;
    if (background && previousId && !kept && nextSelected) {
      setStatusNote("The selected trip is no longer available. Showing the first trip.");
    } else if (!background) {
      setStatusNote("");
    }
    const nextLine =
      !nextTrips.length &&
      !result.scheduleUnavailable &&
      mapped.reason === "not_running" &&
      mapped.nextServiceAt
        ? formatNextService(mapped.nextServiceAt)
        : null;
    setNextService(nextLine);
    setNextServiceAt(
      !nextTrips.length &&
      !result.scheduleUnavailable &&
      mapped.reason === "not_running" &&
      mapped.nextServiceAt
        ? mapped.nextServiceAt
        : null,
    );
    setNoRouteReason(!nextTrips.length ? mapped.reason : undefined);
    setNearestOriginStop(mapped.nearestOriginStop);
    setNearestDestStop(mapped.nearestDestStop);
    setNoStopsNearbyEnd(mapped.noStopsNearbyEnd);
    setTrips(nextTrips);
    setSelectedId(nextSelected?.id ?? null);
    setWalkOnly(result.plan.walkOnly);
    setSamePlace(result.plan.samePlace);
    if (result.scheduleUnavailable) {
      setPhase("no-route");
      return;
    }
    if (result.plan.samePlace) {
      setPhase("idle");
      return;
    }
    setPhase(nextTrips.length ? "results" : "no-route");
  }, []);

  const planTrip = useCallback(async (
    from: Endpoint,
    to: Endpoint,
    background: boolean,
  ) => {
    const request = ++planRequest.current;
    if (!isReady(from) || !isReady(to)) {
      setTrips([]);
      setSelectedId(null);
      setNextService(null);
      setNextServiceAt(null);
      setNoRouteReason(undefined);
      setNearestOriginStop(null);
      setNearestDestStop(null);
      setNoStopsNearbyEnd(undefined);
      setStaleTimesAt(null);
      setWalkOnly(null);
      setSamePlace(false);
      setPhase("idle");
      return;
    }

    if (!background) {
      setTrips([]);
      setNextService(null);
      setNextServiceAt(null);
      setNoRouteReason(undefined);
      setNearestOriginStop(null);
      setNearestDestStop(null);
      setNoStopsNearbyEnd(undefined);
      setStaleTimesAt(null);
      setWalkOnly(null);
      setSamePlace(false);
      setPhase("loading");
    }

    try {
      const result = await runPlan({
        from: { lat: from.lat, lon: from.lon },
        to: { lat: to.lat, lon: to.lon },
        at: leaveAtRef.current?.getTime() ?? Date.now(),
      });
      if (request !== planRequest.current) return;
      if (
        background &&
        tripsRef.current.length > 0 &&
        !result.scheduleUnavailable &&
        !result.live &&
        result.plan.trips.length > 0
      ) {
        setStaleTimesAt(lastPlanAtRef.current ?? new Date().toISOString());
        return;
      }
      setLastPlanAt(new Date().toISOString());
      setStaleTimesAt(null);
      applyPlan(result, background);
    } catch {
      if (request !== planRequest.current) return;
      if (background && tripsRef.current.length) {
        setStaleTimesAt(lastPlanAtRef.current ?? new Date().toISOString());
        return;
      }
      setPhase("error");
    }
  }, [applyPlan]);

  useEffect(() => {
    const background = restoredPlan.current && tripsRef.current.length > 0;
    restoredPlan.current = false;
    void planTrip(start, end, background);
    return () => { planRequest.current += 1; };
  }, [start, end, leaveAt, planTrip]);

  useEffect(() => {
    if (!urlReady.current && !isReady(end) && !parsePlanSearch(search).to) return;
    const parsed = parsePlanSearch(window.location.search);
    const next: PlanUrlState = {
      from: placeFromEndpoint(start, startIsMe),
      to: placeFromEndpoint(end, false),
      trip: selectedId ?? parsed.trip,
      at: leaveAt ? nyInputValue(leaveAt) : null,
      focusTo: parsed.focusTo && !isReady(end),
    };
    // Keep `/plan?to=1` until a destination is chosen, including while From is still locating.
    if (next.focusTo && !next.to) {
      replacePlanUrl({ from: null, to: null, trip: null, at: null, focusTo: true });
      return;
    }
    if (!next.from && !next.to && !next.trip) return;
    replacePlanUrl(next);
  }, [start, end, startIsMe, selectedId, leaveAt, search]);

  useEffect(() => {
    memoryKey.current = planMemoryKey(window.location.search);
    return () => {
      if (!isReady(start) || !isReady(end) || tripsRef.current.length === 0) return;
      planMemory = {
        key: memoryKey.current,
        start,
        end,
        startIsMe,
        trips: tripsRef.current,
        selectedId: selectedIdRef.current,
        phase,
        lastPlanAt: lastPlanAtRef.current,
        staleTimesAt,
        nextService,
        nextServiceAt,
        leaveAt: leaveAt ? nyInputValue(leaveAt) : null,
        noRouteReason,
        nearestOriginStop,
        nearestDestStop,
        noStopsNearbyEnd,
        walkOnly,
        samePlace,
      };
    };
  });

  const planAt = leaveAt?.getTime() ?? Date.now();
  const liveTrip = planUsesLive(planAt);
  const canRefresh =
    isReady(start) &&
    isReady(end) &&
    (phase === "results" || phase === "no-route") &&
    shouldPollPlan(planAt);
  useAdaptivePolling(
    async () => {
      if (!canRefresh) return;
      await planTrip(start, end, true);
    },
    PLAN_REFRESH_MS,
    [canRefresh, start.lat, start.lon, end.lat, end.lon],
    false,
  );

  const wasOffline = useRef(offline);
  useEffect(() => {
    if (wasOffline.current && !offline) void planTrip(start, end, trips.length > 0);
    wasOffline.current = offline;
  }, [offline, planTrip, start, end, trips.length]);

  const applySuggestion = (field: TripField, item: TripPlannerSuggestion) => {
    const label = suggestionDisplayLabel(item);
    const point = { label, lat: item.lat, lon: item.lon };
    if (field === "start") {
      setStart(point);
      setStartQuery(label);
      setStartIsMe(false);
      locationRequest.current += 1;
      setLocating(false);
    } else {
      setEnd(point);
      setEndQuery(label);
    }
    rememberRecentPlace({ label, lat: item.lat, lon: item.lon });
    setRecentPlaces(readRecentPlaces());
    setLookup(null);
    setFocusField(null);
    setActiveIndex(-1);
  };

  const onFieldFocus = (field: TripField) => {
    setActiveField(field);
    const input = document.getElementById(field === "start" ? "trip-start" : "trip-end");
    if (input instanceof HTMLInputElement && input.value) input.select();
    const query = (field === "start" ? startQuery : endQuery).trim();
    setFocusField(query.length < 2 ? field : null);
  };

  const onFieldInput = (field: TripField, value: string) => {
    setActiveIndex(-1);
    const query = value.trim();
    setLookup(query.length >= 2 ? { field, query } : null);
    setFocusField(query.length < 2 ? field : null);
    if (field === "start") {
      locationRequest.current += 1;
      setLocating(false);
      setStartQuery(value);
      setStart(emptyEndpoint());
      setStartIsMe(false);
    } else {
      setEndQuery(value);
      setEnd(emptyEndpoint());
    }
  };

  const closeSuggestions = () => {
    setLookup(null);
    setFocusField(null);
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
      if (lookup?.field === "start" || focusField === "start") closeSuggestions();
      e.preventDefault();
      document.getElementById("trip-end")?.focus();
      return;
    }
    if (lookup?.field !== field && focusField !== field) return;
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
    setStartIsMe(false);
    setStartQuery(end.label);
    setEndQuery(start.label);
    tradePlaces(document.getElementById("trip-start"), document.getElementById("trip-end"));
    spin(document.querySelector(".plan-swap-btn svg"), 180);
  };

  const selected = trips.find((trip) => trip.id === selectedId) ?? trips[0] ?? null;
  const mappedTrip = selected && isReady(start) && isReady(end) && phase === "results"
    ? selected : null;
  const tripVehicles = useTripVehicles(liveTrip ? mappedTrip : null);

  const sceneTrip = useMemo<SceneTrip | null>(
    () => (mappedTrip ? { id: mappedTrip.id, trip: mappedTrip, start, end } : null),
    [mappedTrip, start, end],
  );
  useSceneFields({
    trip: sceneTrip,
    tripVehicles: sceneTrip && liveTrip ? tripVehicles.compact : null,
    selectedRoute: sceneTrip ? rideView(sceneTrip.trip).routeShortName : null,
    selectedBusId: null,
  });
  // Back restores the saved snap in AppShell. Forcing full then half would jump.
  useSheetSnap(skipForcedSnap.current ? null : mappedTrip ? "half" : "full");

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

  const chooseTime = (date?: Date) => {
    setPickerOpen(false);
    timeButtonRef.current?.focus();
    if (!date) {
      setLeaveAt(null);
      setTimeNote("");
      return;
    }
    const problem = planTimeProblem(date, coverage.start, coverage.end);
    if (problem) {
      setLeaveAt(null);
      setTimeNote(problem);
      return;
    }
    setTimeNote("");
    setLeaveAt(date);
  };

  const applyNearestOriginStop = () => {
    if (!nearestOriginStop) return;
    const label = titleCaseMtaLabel(nearestOriginStop.stopName);
    setStart({
      label,
      lat: nearestOriginStop.lat,
      lon: nearestOriginStop.lon,
    });
    setStartIsMe(false);
    setStartQuery(label);
    document.getElementById("trip-start")?.focus();
  };

  const earliestArrive = trips[0]?.arrive;
  const showArrivesFirst =
    trips.length > 1 &&
    earliestArrive != null &&
    trips.filter((trip) => trip.arrive === earliestArrive).length === 1;

  return (
    <section class="plan-page plan-panel" aria-label="Trip planner">
      {offline ? (
        <div class="plan-banner-slot">
          <Banner>
            {lastPlanAt && trips.length > 0
              ? `Offline · times from ${formatNyTime(lastPlanAt)}`
              : "Offline · trip planning needs a connection"}
          </Banner>
        </div>
      ) : null}
      {staleTimesAt && trips.length > 0 ? (
        <div class="plan-banner-slot">
          <Banner>
            {`Times from ${formatNyTime(staleTimesAt)}`}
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
              onFocus={() => onFieldFocus("start")}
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
            onFocus={() => onFieldFocus("end")}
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

      <div class="plan-time-row">
        <span>{leaveAt ? leavingLabel(leaveAt) : "Leaving now"}</span>
        <span aria-hidden="true"> · </span>
        {leaveAt ? (
          <button
            type="button"
            class="plan-time-row__action"
            ref={timeButtonRef}
            onClick={() => chooseTime()}
          >
            Leave now
          </button>
        ) : (
          <button
            type="button"
            class="plan-time-row__action"
            ref={timeButtonRef}
            onClick={() => setPickerOpen(true)}
          >
            Change time
          </button>
        )}
      </div>
      {timeNote ? (
        <p class="plan-hint" role="status">{timeNote}</p>
      ) : null}
      {pickerOpen ? (
        <SchedulePicker
          title="Change time"
          dialogLabel="Change time"
          submitLabel="Show trips"
          note="New York time"
          value={leaveAt ?? new Date()}
          showLiveReset={Boolean(leaveAt)}
          liveResetLabel="Leave now"
          close={() => {
            setPickerOpen(false);
            timeButtonRef.current?.focus();
          }}
          onChange={chooseTime}
        />
      ) : null}

      <span class="sr-only" role="status" aria-live="polite">
        {suggestions.length ? `${suggestions.length} ${suggestions.length === 1 ? "suggestion" : "suggestions"}` : ""}
        {statusNote}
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
      {focusField && !lookup && recentPlaces.length > 0 ? (
        <button
          type="button"
          class="plan-clear-recents"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            clearRecentPlaces();
            setRecentPlaces([]);
          }}
        >
          Clear recents
        </button>
      ) : null}

      {lookup && !suggestionsPending && !suggestions.length ? (
        <p class="plan-hint" role="status">
          No matches
        </p>
      ) : null}
      </div>

      {samePlace ? (
        <p class="plan-hint" role="status">You're already there</p>
      ) : walkOnly != null ? (
        <p class="plan-hint" role="status">{walkHintText(walkOnly)}</p>
      ) : null}

      {phase === "idle" && !samePlace && !lookup && !focusField && !endQuery.trim() && !suggestions.length ? (
        <p class="plan-hint">Type an address, a place like a store or hospital, or a stop.</p>
      ) : null}

      {ferryHint ? (
        <p class="plan-hint" role="status">
          {ferryHint}
        </p>
      ) : null}

      {phase === "no-route" && walkOnly == null ? (
        <StateBlock
          message={
            noRouteReason === "schedule_unavailable"
              ? "Trip times are unavailable right now."
              : "No direct SIM for this trip."
          }
          detail={noRouteDetail}
          action={
            <div class="state-block__actions">
              {noRouteReason === "not_running" && nextServiceAt ? (
                <Button onClick={() => chooseTime(new Date(nextServiceAt))}>
                  Show next trips
                </Button>
              ) : null}
              <Button
                variant={noRouteReason === "not_running" && nextServiceAt ? "secondary" : undefined}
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
            <Button onClick={() => void planTrip(start, end, false)}>
              Retry
            </Button>
          }
        />
      ) : null}

      {phase === "results" && trips.length > 0 ? (
        <Button
          class="plan-share"
          variant="secondary"
          onClick={() => {
            const url = window.location.href;
            const text = startIsMe
              ? "This trip starts from your location."
              : "Trip plan from SimBus.";
            if (typeof navigator.share === "function") {
              void navigator.share({ title: "SimBus trip", text, url }).catch(() => undefined);
              return;
            }
            void navigator.clipboard?.writeText(url).then(() => {
              setStatusNote("Link copied");
            });
          }}
        >
          Share
        </Button>
      ) : null}

      {phase === "loading" || trips.length > 0 ? (
        <div class="plan-results" aria-busy={phase === "loading"}>
          {phase === "loading" ? (
            <>
              <TripCardSkeleton />
              <TripCardSkeleton />
            </>
          ) : trips.map((trip) => (
            <TripCard
              key={trip.id}
              trip={trip}
              start={start}
              end={end}
              selected={selected?.id === trip.id}
              arrivesFirst={showArrivesFirst && trip.arrive === earliestArrive}
              vehicles={liveTrip && selected?.id === trip.id ? tripVehicles.approaching : []}
              onSelect={() => setSelectedId(trip.id)}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}

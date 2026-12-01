import type { CommuteDirection } from "@config/favorites";
import { useState } from "preact/hooks";
import { fetchNearbyRoutes } from "../lib/api";
import type { NearbyStopResult } from "../lib/types";
import { saveNearMeWalkContext, saveUserLocation } from "../lib/user-location";
import { NearMePill } from "./NearMePill";

type NearMeState =
  | { phase: "idle" }
  | { phase: "loading" }
  | { phase: "denied"; message: string }
  | { phase: "results"; results: NearbyStopResult[] }
  | { phase: "empty"; message: string }
  | {
      phase: "hint";
      message: string;
      switchTo: CommuteDirection;
    };

export function NearMeSection({
  direction,
  onSwitchDirection,
  onLocationKnown,
}: {
  direction: CommuteDirection;
  onSwitchDirection: (next: CommuteDirection) => void;
  onLocationKnown?: (lat: number, lon: number) => void;
}) {
  const [state, setState] = useState<NearMeState>({ phase: "idle" });
  const [placeLabel, setPlaceLabel] = useState<string | null>(null);

  const onNearMe = () => {
    if (!navigator.geolocation) {
      setState({
        phase: "denied",
        message: "This browser can’t share location. Try another device.",
      });
      return;
    }
    setState({ phase: "loading" });
    setPlaceLabel(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        saveUserLocation(pos.coords.latitude, pos.coords.longitude);
        onLocationKnown?.(pos.coords.latitude, pos.coords.longitude);
        void fetchNearbyRoutes(
          pos.coords.latitude,
          pos.coords.longitude,
          direction,
        )
          .then((payload) => {
            if (payload.placeLabel) setPlaceLabel(payload.placeLabel);
            if (payload.hint?.kind === "switch_direction") {
              setState({
                phase: "hint",
                message: payload.hint.message,
                switchTo: payload.hint.suggestedDirection,
              });
              return;
            }
            if (!payload.results.length) {
              setState({
                phase: "empty",
                message:
                  "No favorite routes are running in this direction right now.",
              });
              return;
            }
            saveNearMeWalkContext(payload.results);
            setState({ phase: "results", results: payload.results });
          })
          .catch(() => {
            setPlaceLabel(null);
            setState({
              phase: "denied",
              message: "Couldn’t look up nearby stops. Try again in a moment.",
            });
          });
      },
      (err) => {
        setPlaceLabel(null);
        const message =
          err.code === err.PERMISSION_DENIED
            ? "Location is off. Turn it on in settings, then tap Near me again."
            : "We couldn’t get your location. Try again outdoors with signal.";
        setState({ phase: "denied", message });
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60_000 },
    );
  };

  return (
    <section class="near-me-section" aria-label="Near me">
      <button
        type="button"
        class="btn-chunky btn-chunky--primary near-me-btn"
        onClick={onNearMe}
        disabled={state.phase === "loading"}
      >
        {state.phase === "loading" ? "Finding buses…" : "Near me"}
      </button>

      {state.phase === "loading" ? (
        <p class="near-me-place" aria-live="polite">
          <span class="near-me-place-pin" aria-hidden="true">
            📍
          </span>
          Finding where you are…
        </p>
      ) : null}
      {placeLabel ? (
        <p class="near-me-place" aria-live="polite">
          <span class="near-me-place-pin" aria-hidden="true">
            📍
          </span>
          {placeLabel}
        </p>
      ) : null}
      {state.phase === "denied" ? (
        <p class="state-friendly near-me-denied">{state.message}</p>
      ) : null}
      {state.phase === "empty" ? (
        <p class="state-friendly">{state.message}</p>
      ) : null}
      {state.phase === "hint" ? (
        <div class="near-me-hint">
          <p class="state-friendly">{state.message}</p>
          <button
            type="button"
            class="btn-chunky btn-chunky--ghost near-me-switch-btn"
            onClick={() => onSwitchDirection(state.switchTo)}
          >
            {state.switchTo === "to_city" ? "To the city" : "From the city"}
          </button>
        </div>
      ) : null}
      {state.phase === "results" ? (
        <div class="near-me-pills" role="list">
          {state.results.map((hit) => (
            <NearMePill key={hit.routeShortName} hit={hit} />
          ))}
        </div>
      ) : null}
    </section>
  );
}
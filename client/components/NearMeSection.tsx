import type { CommuteDirection } from "@config/favorites";
import { useState } from "preact/hooks";
import { fetchNearbyRoutes } from "../lib/api";
import type { NearbyStopResult } from "../lib/types";
import { NearMeRouteCard } from "./NearMeRouteCard";

type NearMeState =
  | { phase: "idle" }
  | { phase: "loading" }
  | { phase: "denied"; message: string }
  | { phase: "results"; results: NearbyStopResult[] }
  | { phase: "empty"; message: string };

export function NearMeSection({
  direction,
}: {
  direction: CommuteDirection;
}) {
  const [state, setState] = useState<NearMeState>({ phase: "idle" });

  const onNearMe = () => {
    if (!navigator.geolocation) {
      setState({
        phase: "denied",
        message: "This browser can’t share location. Try another device.",
      });
      return;
    }
    setState({ phase: "loading" });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void fetchNearbyRoutes(
          pos.coords.latitude,
          pos.coords.longitude,
          direction,
        )
          .then((payload) => {
            if (!payload.results.length) {
              setState({
                phase: "empty",
                message:
                  "No favorite routes are running in this direction right now.",
              });
              return;
            }
            setState({ phase: "results", results: payload.results });
          })
          .catch(() => {
            setState({
              phase: "denied",
              message: "Couldn’t look up nearby stops. Try again in a moment.",
            });
          });
      },
      (err) => {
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

      {state.phase === "denied" ? (
        <p class="state-friendly">{state.message}</p>
      ) : null}
      {state.phase === "empty" ? (
        <p class="state-friendly">{state.message}</p>
      ) : null}
      {state.phase === "results" ? (
        <div class="near-me-results">
          {state.results.map((hit) => (
            <NearMeRouteCard key={hit.routeShortName} hit={hit} />
          ))}
        </div>
      ) : null}
    </section>
  );
}
import { stopFavoritesForDirection } from "@config/favorites";
import { DirectionMismatchPill } from "../components/DirectionMismatchPill";
import { DirectionToggle } from "../components/DirectionToggle";
import { NearMeSection } from "../components/NearMeSection";
import { RouteShortcuts } from "../components/RouteShortcuts";
import { StopCard } from "../components/StopCard";
import { useCommuteDirection } from "../hooks/useCommuteDirection";
import { useEffect, useMemo, useState } from "preact/hooks";
import { fetchHealth } from "../lib/api";
import { sortFavoritesByWalk } from "../lib/user-location";

export function HomePage() {
  const [fixtureMode, setFixtureMode] = useState(false);
  const {
    direction,
    setDirection,
    applyDirectionFromStoredLocation,
    setDirectionFromLocation,
    directionMismatch,
  } = useCommuteDirection();
  const [walkSortTick, setWalkSortTick] = useState(0);
  const stops = useMemo(
    () => sortFavoritesByWalk(stopFavoritesForDirection(direction)),
    [direction, walkSortTick],
  );

  useEffect(() => {
    void fetchHealth()
      .then((h) => setFixtureMode(h.fixtureMode))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    applyDirectionFromStoredLocation();
  }, [applyDirectionFromStoredLocation]);

  return (
    <>
      {fixtureMode ? (
        <p class="demo-banner">Demo mode — recorded MTA data</p>
      ) : null}
      <DirectionToggle value={direction} onChange={setDirection} />
      {directionMismatch ? (
        <DirectionMismatchPill
          mismatch={directionMismatch}
          onSwitch={setDirection}
        />
      ) : null}
      <RouteShortcuts direction={direction} />
      <NearMeSection
        key={direction}
        direction={direction}
        onLocationKnown={setDirectionFromLocation}
        onWalkContextUpdated={() => setWalkSortTick((t) => t + 1)}
      />
      <div class="plan-trip-cta">
        <a href="/plan" class="btn-chunky btn-chunky--secondary plan-trip-link">
          <span class="plan-trip-label">Plan a trip</span>
          <span class="plan-trip-sub">Pick a start and destination</span>
        </a>
      </div>
      {stops.map((stop) => (
        <StopCard
          key={`${direction}-${stop.stopId}`}
          favorite={stop}
          direction={direction}
        />
      ))}
    </>
  );
}
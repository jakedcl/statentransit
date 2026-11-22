import { stopFavoritesForDirection } from "@config/favorites";
import { DirectionToggle } from "../components/DirectionToggle";
import { NearMeSection } from "../components/NearMeSection";
import { RouteShortcuts } from "../components/RouteShortcuts";
import { StopCard } from "../components/StopCard";
import { useCommuteDirection } from "../hooks/useCommuteDirection";
import { useEffect, useState } from "preact/hooks";
import { fetchHealth } from "../lib/api";

export function HomePage() {
  const [fixtureMode, setFixtureMode] = useState(false);
  const { direction, setDirection } = useCommuteDirection();
  const stops = stopFavoritesForDirection(direction);

  useEffect(() => {
    void fetchHealth()
      .then((h) => setFixtureMode(h.fixtureMode))
      .catch(() => undefined);
  }, []);

  return (
    <>
      {fixtureMode ? (
        <p class="demo-banner">Demo mode — recorded MTA data</p>
      ) : null}
      <DirectionToggle value={direction} onChange={setDirection} />
      <RouteShortcuts direction={direction} />
      <NearMeSection
        key={direction}
        direction={direction}
        onSwitchDirection={setDirection}
      />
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
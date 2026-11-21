import { DEFAULT_STOP_FAVORITES } from "@config/favorites";
import { RouteShortcuts } from "../components/RouteShortcuts";
import { StopCard } from "../components/StopCard";
import { useEffect, useState } from "preact/hooks";
import { fetchHealth } from "../lib/api";

export function HomePage() {
  const [fixtureMode, setFixtureMode] = useState(false);

  useEffect(() => {
    void fetchHealth()
      .then((h) => setFixtureMode(h.fixtureMode))
      .catch(() => undefined);
  }, []);

  return (
    <>
      {fixtureMode ? (
        <p class="status-banner">Demo mode: showing recorded MTA fixtures.</p>
      ) : null}
      <RouteShortcuts />
      {DEFAULT_STOP_FAVORITES.map((stop) => (
        <StopCard key={stop.stopId} favorite={stop} />
      ))}
    </>
  );
}
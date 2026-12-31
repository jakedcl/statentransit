import { useEffect, useState } from "preact/hooks";
import { agencyShownOnMap, type MapAgencyToggles } from "@config/agencies";
import {
  NYCFERRY_AGENCY_ID,
  ferryLandingByStopId,
  nearbyFerryLandings,
  type FerryLanding,
} from "@config/multimodal-hubs";
import {
  fetchFerryDepartures,
  upcomingFerryDepartures,
  type FerryDeparture,
} from "../lib/ferry-schedule";

const CLOCK_MS = 15_000;
const LIVE_REFRESH_MS = 30_000;
const NEARBY_BOATS = 3;

export type FerryNearbyRow = {
  terminal: FerryLanding;
  departures: FerryDeparture[];
  loading: boolean;
  failed: boolean;
};

/**
 * One cached schedule request per nearby ferry landing.
 * Independent of the bus live-board poll. NYC Ferry refreshes while the row is shown
 * so Live countdowns stay current; SI Ferry stays schedule-only.
 */
export function useFerryNearby(
  coords: { lat: number; lon: number } | null,
  enabled: boolean,
  toggles: MapAgencyToggles,
): FerryNearbyRow[] {
  const landings =
    enabled && coords
      ? nearbyFerryLandings(coords.lat, coords.lon).filter((landing) =>
          agencyShownOnMap(landing.agencyId, toggles),
        )
      : [];
  const landingKey = landings.map((landing) => landing.stopId).join("|");
  const [rows, setRows] = useState<Record<string, FerryDeparture[] | null>>({});
  const [loading, setLoading] = useState<Record<string, boolean>>({});
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!landingKey) {
      setRows({});
      setLoading({});
      setFailed({});
      return;
    }
    let cancelled = false;
    const stopIds = landingKey.split("|");
    setLoading(Object.fromEntries(stopIds.map((id) => [id, true])));
    setFailed(Object.fromEntries(stopIds.map((id) => [id, false])));

    const load = (stopId: string) => {
      void fetchFerryDepartures(stopId)
        .then((body) => {
          if (cancelled) return;
          setRows((prev) => ({ ...prev, [stopId]: body.departures }));
          setLoading((prev) => ({ ...prev, [stopId]: false }));
        })
        .catch(() => {
          if (cancelled) return;
          setRows((prev) => ({ ...prev, [stopId]: null }));
          setFailed((prev) => ({ ...prev, [stopId]: true }));
          setLoading((prev) => ({ ...prev, [stopId]: false }));
        });
    };

    for (const stopId of stopIds) load(stopId);

    const liveIds = stopIds.filter(
      (id) => ferryLandingByStopId(id)?.agencyId === NYCFERRY_AGENCY_ID,
    );
    const refreshId =
      liveIds.length === 0
        ? 0
        : window.setInterval(() => {
            for (const stopId of liveIds) load(stopId);
          }, LIVE_REFRESH_MS);

    return () => {
      cancelled = true;
      if (refreshId) window.clearInterval(refreshId);
    };
  }, [landingKey]);

  useEffect(() => {
    if (!landingKey) return;
    const id = window.setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => window.clearInterval(id);
  }, [landingKey]);

  return landings.map((terminal) => {
    const payload = rows[terminal.stopId];
    return {
      terminal,
      departures: payload
        ? upcomingFerryDepartures(payload, new Date(now), NEARBY_BOATS)
        : [],
      loading: Boolean(loading[terminal.stopId]),
      failed: Boolean(failed[terminal.stopId]) || payload === null,
    };
  });
}

export { NYCFERRY_AGENCY_ID };

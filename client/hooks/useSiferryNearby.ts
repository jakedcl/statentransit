import { useEffect, useState } from "preact/hooks";
import {
  nearbySiferryTerminal,
  siferryEnabled,
  type FerryTerminal,
} from "@config/multimodal-hubs";
import {
  fetchSiferryDepartures,
  upcomingSiferryDepartures,
  type SiferryDeparture,
} from "../lib/siferry";

const CLOCK_MS = 15_000;
const NEARBY_BOATS = 3;

export type SiferryNearbyState = {
  terminal: FerryTerminal | null;
  departures: SiferryDeparture[];
  loading: boolean;
  failed: boolean;
};

/**
 * One cached schedule request when the rider is near a ferry terminal.
 * Independent of the bus live-board poll.
 */
export function useSiferryNearby(
  coords: { lat: number; lon: number } | null,
  enabled: boolean,
): SiferryNearbyState {
  const terminal =
    enabled && siferryEnabled() && coords
      ? nearbySiferryTerminal(coords.lat, coords.lon)
      : null;
  const stopId = terminal?.stopId ?? null;
  const [payload, setPayload] = useState<SiferryDeparture[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!stopId) {
      setPayload(null);
      setLoading(false);
      setFailed(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    void fetchSiferryDepartures(stopId)
      .then((body) => {
        if (cancelled) return;
        setPayload(body.departures);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setPayload(null);
        setFailed(true);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [stopId]);

  useEffect(() => {
    if (!stopId) return;
    const id = window.setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => window.clearInterval(id);
  }, [stopId]);

  const departures = payload
    ? upcomingSiferryDepartures(payload, new Date(now), NEARBY_BOATS)
    : [];

  return { terminal, departures, loading, failed };
}

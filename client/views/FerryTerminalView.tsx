import { useEffect, useState } from "preact/hooks";
import { useRoute } from "wouter";
import { SITE_BRAND, SITE_TITLE } from "@config/site-share";
import { getAgency } from "@config/agencies";
import {
  NYCFERRY_AGENCY_ID,
  SIFERRY_AGENCY_ID,
  ferryLandingByStopId,
} from "@config/multimodal-hubs";
import { FerryTerminalCard } from "../components/FerryCard";
import { StopExtras } from "../components/StopExtras";
import { StateBlock } from "../components/ui/StateBlock";
import { useSheetSnap } from "../shell/BottomSheet";
import { fetchBusAlerts, fetchGtfsGeoBundle, loadedGtfsGeoBundle } from "../lib/api";
import type { GtfsGeoBundle } from "../lib/types";
import {
  fetchFerryDepartures,
  upcomingFerryDepartures,
  type FerryDeparture,
} from "../lib/ferry-schedule";
import type { ServiceAlert } from "../lib/types";

const CARD_LIMIT = 6;
const LIVE_REFRESH_MS = 30_000;

export function FerryTerminalView() {
  const [, params] = useRoute("/stop/:id");
  const stopId = decodeURIComponent(params?.id ?? "");
  const terminal = ferryLandingByStopId(stopId);
  const [fromHere, setFromHere] = useState<FerryDeparture[]>([]);
  const [fromOther, setFromOther] = useState<FerryDeparture[]>([]);
  const [alerts, setAlerts] = useState<ServiceAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [geo, setGeo] = useState<GtfsGeoBundle | null>(loadedGtfsGeoBundle);

  useSheetSnap("half");

  useEffect(() => {
    void fetchGtfsGeoBundle()
      .then(setGeo)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    document.title = terminal ? `${terminal.name} · ${SITE_BRAND}` : SITE_TITLE;
    return () => {
      document.title = SITE_TITLE;
    };
  }, [terminal]);

  useEffect(() => {
    if (!terminal) return;
    let cancelled = false;
    setLoading(true);
    setError(false);

    const load = () => {
      const otherId =
        terminal.agencyId === SIFERRY_AGENCY_ID ? terminal.destinationStopId : undefined;
      const requests = [fetchFerryDepartures(terminal.stopId)];
      if (otherId) requests.push(fetchFerryDepartures(otherId));
      void Promise.all(requests)
        .then(([here, other]) => {
          if (cancelled) return;
          setFromHere(here.departures);
          setFromOther(other?.departures ?? []);
          setLoading(false);
        })
        .catch(() => {
          if (cancelled) return;
          setError(true);
          setLoading(false);
        });
    };

    load();
    const refreshId =
      terminal.agencyId === NYCFERRY_AGENCY_ID
        ? window.setInterval(load, LIVE_REFRESH_MS)
        : 0;

    if (terminal.agencyId === NYCFERRY_AGENCY_ID) {
      void fetchBusAlerts([])
        .then((payload) => {
          if (cancelled) return;
          setAlerts(payload.alerts.filter((alert) => alert.agencyId === NYCFERRY_AGENCY_ID));
        })
        .catch(() => {
          if (!cancelled) setAlerts([]);
        });
    } else {
      setAlerts([]);
    }

    return () => {
      cancelled = true;
      if (refreshId) window.clearInterval(refreshId);
    };
  }, [terminal]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  if (!terminal) {
    return (
      <StateBlock
        message="We couldn't find that ferry terminal."
        action={
          <a href="/" class="ui-btn ui-btn--secondary">
            Go to Arrivals
          </a>
        }
      />
    );
  }

  const at = new Date(now);
  const agency = getAgency(terminal.agencyId);
  const live = fromHere.some((row) => row.status === "live");
  return (
    <section class="detail-page stop-view ferry-terminal-view" aria-labelledby="ferry-view-title">
      <header class="detail-header">
        <div class="detail-header__titles">
          <h1 id="ferry-view-title" class="detail-title">
            {terminal.name}
          </h1>
          <p class="detail-meta">
            {agency.shortName} · {live ? "Live" : "Scheduled"}
            {agency.defaultFareNote ? ` · ${agency.defaultFareNote}` : ""}
          </p>
        </div>
      </header>
      <FerryTerminalCard
        terminal={terminal}
        fromHere={upcomingFerryDepartures(fromHere, at, CARD_LIMIT)}
        fromOther={upcomingFerryDepartures(fromOther, at, CARD_LIMIT)}
        loading={loading}
        error={error}
        alerts={alerts}
      />
      <StopExtras lat={terminal.lat} lon={terminal.lon} mode="ferry" geo={geo} />
    </section>
  );
}

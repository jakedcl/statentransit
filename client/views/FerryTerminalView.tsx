import { useEffect, useMemo, useState } from "preact/hooks";
import { useRoute } from "wouter";
import { SITE_BRAND, SITE_TITLE } from "@config/site-share";
import {
  siferryEnabled,
  siferryTerminalByStopId,
} from "@config/multimodal-hubs";
import { FerryTerminalCard } from "../components/FerryCard";
import { StateBlock } from "../components/ui/StateBlock";
import { useSheetSnap } from "../shell/BottomSheet";
import { useSceneFields } from "../shell/scene";
import {
  fetchSiferryDepartures,
  upcomingSiferryDepartures,
  type SiferryDeparture,
} from "../lib/siferry";

const STOP_FOCUS_ZOOM = 16;
const CARD_LIMIT = 6;

export function FerryTerminalView() {
  const [, params] = useRoute("/stop/:id");
  const stopId = decodeURIComponent(params?.id ?? "");
  const terminal = siferryTerminalByStopId(stopId);
  const [fromHere, setFromHere] = useState<SiferryDeparture[]>([]);
  const [fromOther, setFromOther] = useState<SiferryDeparture[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const focus = useMemo(
    () => (terminal ? { lat: terminal.lat, lon: terminal.lon, zoom: STOP_FOCUS_ZOOM } : null),
    [terminal],
  );
  useSceneFields({ focus });
  useSheetSnap("half");

  useEffect(() => {
    document.title = terminal ? `${terminal.name} · ${SITE_BRAND}` : SITE_TITLE;
    return () => {
      document.title = SITE_TITLE;
    };
  }, [terminal]);

  useEffect(() => {
    if (!terminal || !siferryEnabled()) return;
    let cancelled = false;
    setLoading(true);
    setError(false);
    void Promise.all([
      fetchSiferryDepartures(terminal.stopId),
      fetchSiferryDepartures(terminal.destinationStopId),
    ])
      .then(([here, other]) => {
        if (cancelled) return;
        setFromHere(here.departures);
        setFromOther(other.departures);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError(true);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [terminal]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  if (!siferryEnabled() || !terminal) {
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
  return (
    <section class="detail-page stop-view ferry-terminal-view" aria-labelledby="ferry-view-title">
      <header class="detail-header">
        <div class="detail-header__titles">
          <h1 id="ferry-view-title" class="detail-title">
            {terminal.name}
          </h1>
          <p class="detail-meta">Staten Island Ferry · Scheduled · Free</p>
        </div>
      </header>
      <FerryTerminalCard
        terminal={terminal}
        fromHere={upcomingSiferryDepartures(fromHere, at, CARD_LIMIT)}
        fromOther={upcomingSiferryDepartures(fromOther, at, CARD_LIMIT)}
        loading={loading}
        error={error}
      />
    </section>
  );
}

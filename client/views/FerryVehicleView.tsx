import { useEffect, useState } from "preact/hooks";
import { useRoute } from "wouter";
import { SITE_BRAND, SITE_TITLE } from "@config/site-share";
import { matchesFerryVehicle } from "@config/ferry-identity";
import { ferryRouteName, nycferryEnabled } from "@config/multimodal-hubs";
import { StateBlock } from "../components/ui/StateBlock";
import { useSheetSnap } from "../shell/BottomSheet";
import { fetchNycferryVehicles, type FerryVehicle } from "../lib/ferry-schedule";

const LIVE_REFRESH_MS = 30_000;

export function FerryVehicleView() {
  const [, params] = useRoute("/ferry/:id");
  const vehicleId = decodeURIComponent(params?.id ?? "");
  const [vehicle, setVehicle] = useState<FerryVehicle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useSheetSnap("half");

  useEffect(() => {
    document.title = vehicle
      ? `${ferryRouteName(vehicle.routeId)} boat · ${SITE_BRAND}`
      : SITE_TITLE;
    return () => {
      document.title = SITE_TITLE;
    };
  }, [vehicle]);

  useEffect(() => {
    if (!nycferryEnabled() || !vehicleId) return;
    let cancelled = false;
    const load = () => {
      void fetchNycferryVehicles()
        .then((payload) => {
          if (cancelled) return;
          const match =
            payload.vehicles.find((row) => matchesFerryVehicle(row, vehicleId)) ?? null;
          setVehicle(match);
          setError(!match);
          setLoading(false);
        })
        .catch(() => {
          if (cancelled) return;
          setError(true);
          setLoading(false);
        });
    };
    load();
    const id = window.setInterval(load, LIVE_REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [vehicleId]);

  if (!nycferryEnabled() || !vehicleId) {
    return (
      <StateBlock
        message="We couldn't find that ferry."
        action={
          <a href="/" class="ui-btn ui-btn--secondary">
            Go to Arrivals
          </a>
        }
      />
    );
  }

  return (
    <section class="detail-page stop-view ferry-terminal-view" aria-labelledby="ferry-boat-title">
      <header class="detail-header">
        <div class="detail-header__titles">
          <h1 id="ferry-boat-title" class="detail-title">
            {vehicle?.label || ferryRouteName(vehicle?.routeId) || "NYC Ferry"}
          </h1>
          <p class="detail-meta">
            NYC Ferry · Live
            {vehicle?.routeId ? ` · ${ferryRouteName(vehicle.routeId)}` : ""}
          </p>
        </div>
      </header>
      {loading && !vehicle ? (
        <ul class="arrivals-skeleton" aria-hidden="true">
          <li />
          <li />
        </ul>
      ) : null}
      {error && !vehicle ? (
        <p class="state-block__msg">This boat isn’t showing on the live map right now.</p>
      ) : null}
    </section>
  );
}

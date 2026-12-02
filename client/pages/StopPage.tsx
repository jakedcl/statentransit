import {
  DEFAULT_STOP_FAVORITES,
  buildFromCityStopFavorites,
} from "@config/favorites";
import { commuteFromPosition } from "@config/arrivals";
import { StopCard } from "../components/StopCard";
import { titleCaseMtaLabel } from "../lib/mta-label";
import { readUserLocation } from "../lib/user-location";
import { useEffect, useMemo, useState } from "preact/hooks";
import { Link, useRoute } from "wouter";

export function StopPage() {
  const [, params] = useRoute("/stop/:id");
  const stopId = params?.id ?? "";
  const [highlightRoute, setHighlightRoute] = useState<string | undefined>();
  const [labelOverride, setLabelOverride] = useState<string | undefined>();

  const direction = useMemo(() => {
    const stored = readUserLocation();
    if (stored) return commuteFromPosition(stored.lat, stored.lon);
    return "to_city" as const;
  }, [stopId]);

  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    setHighlightRoute(qs.get("route") ?? undefined);
    setLabelOverride(qs.get("label") ?? undefined);
  }, [stopId]);

  const favorite = useMemo(() => {
    const all = [...DEFAULT_STOP_FAVORITES, ...buildFromCityStopFavorites()];
    const known = all.find((s) => s.stopId === stopId);
    const base = known ?? {
      stopId,
      label: labelOverride ?? `Stop ${stopId}`,
      subtitle: "MTA bus stop",
    };
    if (highlightRoute) {
      return {
        ...base,
        label: labelOverride ?? base.label,
        subtitle: `Route ${highlightRoute}`,
        expressRoutes: [highlightRoute],
      };
    }
    return { ...base, label: labelOverride ?? base.label };
  }, [stopId, highlightRoute, labelOverride]);

  const pageTitle = titleCaseMtaLabel(favorite.label);

  return (
    <section class="detail-page stop-page" aria-label={`Stop ${stopId}`}>
      <header class="detail-header">
        <Link href="/" class="detail-back" aria-label="Back to arrivals">
          ←
        </Link>
        <h1 class="detail-title">{pageTitle}</h1>
      </header>
      <StopCard
        favorite={favorite}
        direction={direction}
        highlightRoute={highlightRoute}
        embedded
      />
    </section>
  );
}
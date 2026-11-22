import {
  DEFAULT_STOP_FAVORITES,
  buildFromCityStopFavorites,
} from "@config/favorites";
import { StopCard } from "../components/StopCard";
import { useCommuteDirection } from "../hooks/useCommuteDirection";
import { titleCaseMtaLabel } from "../lib/mta-label";
import { useEffect, useMemo, useState } from "preact/hooks";
import { Link, useRoute } from "wouter";

export function StopPage() {
  const [, params] = useRoute("/stop/:id");
  const stopId = params?.id ?? "";
  const { direction } = useCommuteDirection();
  const [highlightRoute, setHighlightRoute] = useState<string | undefined>();
  const [labelOverride, setLabelOverride] = useState<string | undefined>();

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
    <section class="stop-page" aria-label={`Stop ${stopId}`}>
      <header class="route-page-header">
        <Link href="/" class="btn-back" aria-label="Back to home">
          ←
        </Link>
        <h1 class="stop-page-title">{pageTitle}</h1>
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
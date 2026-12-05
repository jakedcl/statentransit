import {
  DEFAULT_STOP_FAVORITES,
  buildFromCityStopFavorites,
} from "@config/favorites";
import { commuteDirectionLabel, commuteFromPosition } from "@config/arrivals";
import { isInRouteScope } from "@config/scope";
import { StopCard } from "../components/StopCard";
import { IconButton } from "../components/ui/IconButton";
import { formatCurbIncludesLine } from "../lib/curb-label";
import { titleCaseMtaLabel } from "../lib/mta-label";
import { fetchStopInfo } from "../lib/api";
import { readUserLocation } from "../lib/user-location";
import { useEffect, useMemo, useState } from "preact/hooks";
import { useRoute } from "wouter";

export function StopPage() {
  const [, params] = useRoute("/stop/:id");
  const stopId = params?.id ?? "";
  const [highlightRoute, setHighlightRoute] = useState<string | undefined>();
  const [labelOverride, setLabelOverride] = useState<string | undefined>();
  const [fetchedName, setFetchedName] = useState<string | undefined>();
  const [fetchedRoutes, setFetchedRoutes] = useState<string[] | undefined>();
  const [memberStops, setMemberStops] = useState<
    Array<{ stopId: string; name: string }>
  >([]);

  const direction = useMemo(() => {
    const stored = readUserLocation();
    if (stored) return commuteFromPosition(stored.lat, stored.lon);
    return "to_city" as const;
  }, [stopId]);

  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    setHighlightRoute(qs.get("route") ?? undefined);
    setLabelOverride(qs.get("label") ?? undefined);
    setFetchedName(undefined);
    setFetchedRoutes(undefined);
    setMemberStops([]);
  }, [stopId]);

  useEffect(() => {
    if (!stopId) return;
    let cancelled = false;
    void fetchStopInfo(stopId)
      .then((info) => {
        if (cancelled) return;
        setFetchedName(info.name);
        setFetchedRoutes(
          info.routes
            .map((route) => route.shortName)
            .filter((shortName) => isInRouteScope(shortName)),
        );
        setMemberStops(info.memberStops ?? []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [stopId]);

  const favorite = useMemo(() => {
    const all = [...DEFAULT_STOP_FAVORITES, ...buildFromCityStopFavorites()];
    const known = all.find((s) => s.stopId === stopId);
    const resolvedLabel =
      labelOverride ??
      fetchedName ??
      known?.label ??
      `Stop ${stopId}`;
    const base = known ?? {
      stopId,
      label: resolvedLabel,
      subtitle: "MTA bus stop",
      expressRoutes: fetchedRoutes,
    };
    const routes =
      fetchedRoutes ?? base.expressRoutes ?? known?.expressRoutes;
    if (highlightRoute) {
      return {
        ...base,
        label: resolvedLabel,
        subtitle: `Route ${highlightRoute}`,
        expressRoutes: [highlightRoute],
      };
    }
    return {
      ...base,
      label: resolvedLabel,
      expressRoutes: routes,
    };
  }, [stopId, highlightRoute, labelOverride, fetchedName, fetchedRoutes]);

  const pageTitle = titleCaseMtaLabel(favorite.label);
  const directionLabel = commuteDirectionLabel(direction);
  const includesLine = formatCurbIncludesLine(memberStops, favorite.label);

  useEffect(() => {
    document.title = `${pageTitle} · Staten Transit`;
    return () => {
      document.title = "Staten Transit";
    };
  }, [pageTitle]);

  return (
    <section class="detail-page stop-page" aria-label={pageTitle}>
      <header class="detail-header">
        <IconButton
          label="Back"
          class="detail-back"
          onClick={() => {
            if (window.history.length > 1) window.history.back();
            else window.location.href = "/";
          }}
        >
          ←
        </IconButton>
        <div class="detail-header__titles">
          <h1 class="detail-title">{pageTitle}</h1>
          {includesLine ? (
            <p class="stop-card__includes detail-includes">{includesLine}</p>
          ) : null}
          <p class="detail-meta">{directionLabel}</p>
        </div>
      </header>
      <StopCard
        favorite={favorite}
        direction={direction}
        highlightRoute={highlightRoute}
        embedded
        memberStops={memberStops}
      />
    </section>
  );
}
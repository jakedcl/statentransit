import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { fetchStopMonitoring } from "../../lib/api";
import { formatMinutes, formatObservationAge } from "../../lib/format";
import { mergeMapStopArrivals } from "../../lib/map-stop-arrivals";
import { MAX_ARRIVALS_PER_ROUTE } from "../../lib/stop-card-arrivals";
import { shortHeadsign, titleCaseMtaLabel } from "../../lib/mta-label";
import { occupancyLevel } from "../../lib/occupancy";
import type { StopArrival, StopMonitoringPayload } from "../../lib/types";
import { usePolling } from "../../hooks/usePolling";
import { ArrivalTime } from "../ui/ArrivalTime";
import { IconButton } from "../ui/IconButton";
import { IconX } from "../ui/Icons";
import { commuteDirectionLabel, commuteFromPosition } from "@config/arrivals";
import { RouteBullet } from "../RouteBullet";
import { stopPageHref } from "../ui/RouteBadge";
import { readUserLocation } from "../../lib/user-location";

function arrivalDetail(arrival: StopArrival, following: StopArrival[]): string {
  const live = arrival.trackingState === "live" ? "Live" : "";
  const seats = occupancyLevel(arrival.occupancy).label;
  const then = following
    .filter((row) => row.minutesAway != null && row.destinationName === arrival.destinationName)
    .slice(0, MAX_ARRIVALS_PER_ROUTE - 1)
    .map((row) => formatMinutes(row.minutesAway));
  return [live, seats, then.length ? `then ${then.join(", ")}` : ""].filter(Boolean).join(" · ");
}

export function MapMergedStopCard({
  name,
  stopIds,
  onClose,
}: {
  name: string;
  stopIds: string[];
  onClose: () => void;
}) {
  const stopKey = stopIds.join(",");
  const [data, setData] = useState<{ key: string; updatedAt: number; payloads: StopMonitoringPayload[] }>();
  const latestRequest = useRef(0);
  const [clock, setClock] = useState(Date.now);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const { loading, error } = usePolling(async () => {
    const request = ++latestRequest.current;
    const responses = await Promise.allSettled(stopIds.map(fetchStopMonitoring));
    if (request !== latestRequest.current) return;
    const payloads = responses.flatMap((response) => response.status === "fulfilled" ? [response.value] : []);
    if (payloads.length === 0) throw new Error("Couldn’t load arrivals.");
    const updatedAt = Date.now();
    setData({ key: stopKey, updatedAt, payloads });
    setClock(updatedAt);
  }, [stopKey]);

  const selection = data?.key === stopKey ? data : undefined;
  const byRoute = useMemo(() => mergeMapStopArrivals(selection?.payloads ?? []), [selection]);
  const displayName = titleCaseMtaLabel(name);
  const stored = readUserLocation();
  const directionLabel = stored
    ? commuteDirectionLabel(commuteFromPosition(stored.lat, stored.lon))
    : null;
  const primaryStopId = stopIds[0] ?? "";

  return (
    <aside
      class="map-card map-card--stop"
      aria-label={`Arrivals at ${displayName}`}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <header class="map-card__head">
        <div class="map-card__title-block">
          <h2 class="map-card__title">
            <a href={stopPageHref(primaryStopId)} class="map-card__stop-link">
              {displayName}
            </a>
          </h2>
          {directionLabel ? (
            <p class="map-card__meta">{directionLabel}</p>
          ) : null}
        </div>
        <IconButton label="Close selection" onClick={onClose}>
          <IconX />
        </IconButton>
      </header>
      <div class="map-stop-arrivals" aria-busy={loading && !selection}>
        {error ? <p class="map-card__meta">Couldn’t load arrivals.</p> : null}
        {[...byRoute.entries()].map(([route, rows]) => (
          <section class="map-stop-route" key={route} aria-label={route}>
            <RouteBullet route={route} large />
            <ul class="map-stop-arrival-list">
              {rows.map((arrival, index) => {
                const destination = shortHeadsign(arrival.destinationName);
                const detail = arrivalDetail(arrival, rows.slice(index + 1));
                return (
                  <li class="map-stop-arrival" key={index}>
                    <div class="map-stop-arrival__info">
                      <div class="map-stop-arrival__destination" title={destination}>{destination}</div>
                      {detail ? <div class="map-stop-arrival__detail">{detail}</div> : null}
                    </div>
                    <ArrivalTime minutes={arrival.minutesAway} />
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {!error && selection && !byRoute.size ? (
          <p class="map-card__meta">No SIM buses right now.</p>
        ) : null}
      </div>
      {selection && byRoute.size ? (
        <p class="map-stop-updated">{formatObservationAge(Math.floor((clock - selection.updatedAt) / 1000))}</p>
      ) : null}
      {primaryStopId ? (
        <a class="map-card__link" href={stopPageHref(primaryStopId)}>
          Open stop page
        </a>
      ) : null}
    </aside>
  );
}

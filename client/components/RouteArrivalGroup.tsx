import { arrivalIdentityKey } from "@config/arrival-identity";
import { groupArrivalRowsByHeadsign } from "../lib/arrival-list-display";
import { formatNyTime } from "../lib/format";
import type { StopArrival } from "../lib/types";
import { shortHeadsign } from "../lib/mta-label";
import {
  ArrivalTimesInline,
  ScheduledTimesInline,
} from "./ui/ArrivalTimesInline";
import { RoutePillLink } from "./ui/RoutePill";

/** Route header (large bullet) with arrivals listed below. */
export function RouteArrivalGroup({
  route,
  arrivals,
  variant = "compact",
  asOf,
}: {
  route: string;
  arrivals: StopArrival[];
  variant?: "compact" | "map";
  asOf?: string | null;
}) {
  if (!arrivals.length) return null;
  const sectionClass =
    variant === "map" ? "map-stop-route" : "stop-route-group";

  return (
    <section class={sectionClass} aria-label={`${route} arrivals`}>
      <RoutePillLink route={route} size="bullet" />
      <ul class={variant === "map" ? "map-stop-arrival-list" : "stop-route-group__list"}>
        {groupArrivalRowsByHeadsign(arrivals).map((row, index) => {
          const destination = shortHeadsign(row.destinationName);
          const scheduled = row.scheduled;
          const key =
            arrivalIdentityKey(row.arrivals[0]) ||
            `${scheduled ? "s" : "l"}-${index}`;
          const destContinued =
            variant !== "map" && scheduled && !row.showDestination;
          const tripIds = row.arrivals
            .map((arrival) => arrival.tripId)
            .filter((id): id is string => Boolean(id))
            .join(" ");
          return (
            <li
              class={
                variant === "map"
                  ? `map-stop-arrival${scheduled ? " map-stop-arrival--scheduled" : ""}`
                  : `arrival-row stop-route-group__row${scheduled ? " arrival-row--scheduled" : ""}${destContinued ? " arrival-row--dest-continued" : ""}`
              }
              key={key}
              data-trip-id={tripIds || undefined}
            >
              <div
                class={
                  variant === "map"
                    ? "map-stop-arrival__info"
                    : "stop-route-group__info"
                }
              >
                {row.showDestination ? (
                  <div
                    class={
                      variant === "map"
                        ? "map-stop-arrival__destination"
                        : "arrival-row__dest stop-route-group__dest"
                    }
                    title={destination}
                  >
                    {destination}
                  </div>
                ) : null}
              </div>
              {scheduled ? (
                <ScheduledTimesInline
                  aimedTimes={row.arrivals.map((a) => a.aimedArrivalTime)}
                />
              ) : (
                <ArrivalTimesInline
                  minutesList={row.arrivals.map((a) => a.minutesAway)}
                  live={row.arrivals.some((a) => a.trackingState === "live")}
                />
              )}
              {variant === "compact" && asOf && index === 0 ? (
                <span class="arrival-row__asof">
                  As of {formatNyTime(asOf)}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
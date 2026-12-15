import { arrivalIdentityKey } from "@config/arrival-identity";
import { sameCanonicalHeadsign } from "@config/destination-label";
import { formatNyTime, formatScheduledAt } from "../lib/format";
import type { StopArrival } from "../lib/types";
import { shortHeadsign } from "../lib/mta-label";
import { ArrivalTime } from "./ui/ArrivalTime";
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
        {arrivals.map((arrival, index) => {
          const destination = shortHeadsign(arrival.destinationName);
          const previous = index > 0 ? arrivals[index - 1] : undefined;
          const showDestination =
            !previous ||
            !sameCanonicalHeadsign(
              arrival.destinationName,
              previous.destinationName,
            );
          const scheduled = arrival.trackingState === "scheduled";
          const key = arrivalIdentityKey(arrival) || String(index);
          return (
            <li
              class={
                variant === "map"
                  ? `map-stop-arrival${scheduled ? " map-stop-arrival--scheduled" : ""}`
                  : `arrival-row stop-route-group__row${scheduled ? " arrival-row--scheduled" : ""}${showDestination ? "" : " arrival-row--dest-continued"}`
              }
              key={key}
            >
              <div
                class={
                  variant === "map"
                    ? "map-stop-arrival__info"
                    : "stop-route-group__info"
                }
              >
                {showDestination ? (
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
                <span class="arrival-scheduled">
                  Scheduled {formatScheduledAt(arrival.aimedArrivalTime)}
                </span>
              ) : (
                <ArrivalTime minutes={arrival.minutesAway} />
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
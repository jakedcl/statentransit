import type { StopArrival } from "../lib/types";
import { formatMinutes } from "../lib/format";
import { shortHeadsign } from "../lib/mta-label";
import { RouteBadge } from "./ui/RouteBadge";

export function ArrivalRow({ arrival }: { arrival: StopArrival }) {
  const minutes =
    arrival.minutesAway != null ? formatMinutes(arrival.minutesAway) : "—";
  return (
    <div class="arrival-row">
      <RouteBadge route={arrival.routeShortName} />
      <span class="arrival-row__min" aria-label={`${minutes} minutes`}>
        {minutes}
      </span>
      <span class="arrival-row__unit">min</span>
      <span class="arrival-row__dest">{shortHeadsign(arrival.destinationName)}</span>
    </div>
  );
}
import type { StopArrival } from "../lib/types";
import { shortHeadsign } from "../lib/mta-label";
import { ArrivalTime } from "./ui/ArrivalTime";
import { RouteBadge } from "./ui/RouteBadge";

export function ArrivalRow({ arrival }: { arrival: StopArrival }) {
  const destination = shortHeadsign(arrival.destinationName);
  return (
    <div class="arrival-row">
      <RouteBadge route={arrival.routeShortName} />
      <ArrivalTime minutes={arrival.minutesAway} />
      <span class="arrival-row__dest" title={destination}>{destination}</span>
    </div>
  );
}

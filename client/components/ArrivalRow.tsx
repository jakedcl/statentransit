import { formatNyTime } from "../lib/format";
import type { StopArrival } from "../lib/types";
import { shortHeadsign } from "../lib/mta-label";
import { ArrivalTime } from "./ui/ArrivalTime";
import { RouteBadgeLink } from "./ui/RouteBadgeLink";

export function ArrivalRow({ arrival, asOf }: { arrival: StopArrival; asOf?: string | null }) {
  const destination = shortHeadsign(arrival.destinationName);
  return (
    <div class="arrival-row">
      <RouteBadgeLink route={arrival.routeShortName} />
      <ArrivalTime minutes={arrival.minutesAway} />
      <span class="arrival-row__dest" title={destination}>{destination}</span>
      {asOf ? <span class="arrival-row__asof">As of {formatNyTime(asOf)}</span> : null}
    </div>
  );
}

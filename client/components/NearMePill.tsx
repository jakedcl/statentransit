import { Link } from "wouter";
import { titleCaseMtaLabel } from "../lib/mta-label";
import type { NearbyStopResult } from "../lib/types";
import { RouteBullet } from "./RouteBullet";

export function NearMePill({ hit }: { hit: NearbyStopResult }) {
  const stop = titleCaseMtaLabel(hit.stopName);
  const walk = hit.walkMinutes;
  const params = new URLSearchParams({
    route: hit.routeShortName,
    label: hit.stopName,
  });
  const href = `/stop/${hit.stopId}?${params.toString()}`;

  return (
    <Link href={href} class="near-me-pill">
      <RouteBullet route={hit.routeShortName} />
      <span class="near-me-pill-text">
        <span class="near-me-pill-stop">{stop}</span>
        <span class="near-me-pill-sep" aria-hidden="true">
          {" "}
          ·{" "}
        </span>
        <span class="near-me-pill-walk">{walk} min walk</span>
      </span>
    </Link>
  );
}
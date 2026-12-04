import { titleCaseMtaLabel } from "../lib/mta-label";
import type { RouteLayoutDirection } from "../lib/types";

export function RouteStopsList({
  directions,
}: {
  directions: RouteLayoutDirection[];
}) {
  if (!directions.length) return null;

  return (
    <div class="route-stops">
      {directions.map((dir) => (
        <section key={dir.directionId} class="route-stops__dir">
          <h2 class="route-stops__heading">{dir.directionLabel}</h2>
          <ol class="route-stops__list">
            {dir.stops.map((stop) => (
              <li key={stop.stopId}>
                <a class="route-stops__link" href={`/stop/${stop.stopId}`}>
                  <span class="route-stops__name">
                    {titleCaseMtaLabel(stop.name)}
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
import { alsoRoutesAtStop } from "@config/stop-also-routes";
import type { StopRouteServiceSource } from "@config/stop-route-service";
import type { TravelDirectionFilter } from "@config/travel-direction-filter";
import { lineFilterAllows } from "@config/line-filter";
import { RoutePillLink } from "./ui/RoutePill";
import { useLineFilter } from "../lib/line-filter";

export function StopAlsoRoutes({
  stopId,
  filter,
  source,
  presentRoutes,
}: {
  stopId: string;
  filter: TravelDirectionFilter;
  source: StopRouteServiceSource | null;
  presentRoutes: ReadonlySet<string>;
}) {
  const { filter: lineFilter } = useLineFilter();
  if (!source) return null;
  const routes = alsoRoutesAtStop(stopId, filter, source, presentRoutes).filter((route) =>
    lineFilterAllows(lineFilter, route),
  );
  if (!routes.length) return null;

  return (
    <div class="stop-also-routes" aria-label="Also stops here">
      <p class="stop-also-routes__label">Also stops here</p>
      <ul class="stop-also-routes__list">
        {routes.map((route) => (
          <li key={route}>
            <RoutePillLink route={route} size="also" tone="muted" />
          </li>
        ))}
      </ul>
    </div>
  );
}
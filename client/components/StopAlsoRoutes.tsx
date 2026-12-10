import { alsoRoutesAtStop } from "@config/stop-also-routes";
import type { StopRouteServiceSource } from "@config/stop-route-service";
import type { TravelDirectionFilter } from "@config/travel-direction-filter";
import { RoutePillLink } from "./ui/RoutePill";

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
  if (!source) return null;
  const routes = alsoRoutesAtStop(stopId, filter, source, presentRoutes);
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
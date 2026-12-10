import { routeMapColor } from "@config/route-palette";
import { alsoRoutesAtStop } from "@config/stop-also-routes";
import { mutedColor } from "../lib/network-line-style";
import type { StopRouteServiceSource } from "@config/stop-route-service";
import type { TravelDirectionFilter } from "@config/travel-direction-filter";
import { routePageHref } from "./ui/RouteBadge";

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
        {routes.map((route) => {
          const color = mutedColor(routeMapColor(route));
          return (
            <li key={route}>
              <a
                class="stop-also-routes__pill"
                href={routePageHref(route)}
                style={{ "--pill-color": color }}
                aria-label={`Route ${route}`}
              >
                {route}
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
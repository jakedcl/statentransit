import { MAP_FILTER_SHOW_ALL_LABEL } from "@config/map-filter-ui";
import { RoutePillLink } from "./ui/RoutePill";
import { useLineFilter } from "../lib/line-filter";
import { useScene } from "../shell/scene";

const MAX_PILLS = 4;

/**
 * "Only these lines" note for lists the Layers line filter narrows (Nearby, stop page).
 * Nothing renders without a filter, so lists look exactly as before. Picked lines with no
 * service keep their color and have a separate status.
 */
export function LineFilterNote() {
  const { filter, active, clear } = useLineFilter();
  const { activeRoutes } = useScene();
  if (!active) return null;
  const isIdle = (route: string) => activeRoutes !== null && !activeRoutes.has(route);
  const shown = [...filter.filter((r) => !isIdle(r)), ...filter.filter(isIdle)].slice(0, MAX_PILLS);
  const running = shown.filter((route) => !isIdle(route));
  const idle = shown.filter(isIdle);
  const more = filter.length - shown.length;
  return (
    <div class="line-filter-note" role="status">
      <span class="line-filter-note__label">Only</span>
      <span class="line-filter-note__routes">
        {running.map((route) => (
          <RoutePillLink key={route} route={route} size="badge" />
        ))}
        {idle.length > 0 ? (
          <span class="line-filter-note__idle">
            {running.length > 0 ? <span>Not running</span> : null}
            {idle.map((route) => (
              <RoutePillLink key={route} route={route} size="badge" aria-label={`Route ${route}, not running now`} />
            ))}
            {running.length === 0 ? <span>Not running</span> : null}
          </span>
        ) : null}
        {more > 0 ? <span class="line-filter-note__more">+{more}</span> : null}
      </span>
      <button type="button" class="line-filter-note__clear" onClick={clear}>
        {MAP_FILTER_SHOW_ALL_LABEL}
      </button>
    </div>
  );
}

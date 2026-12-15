import { MAP_FILTER_SHOW_ALL_LABEL } from "@config/map-filter-ui";
import { RoutePill } from "./ui/RoutePill";
import { useLineFilter } from "../lib/line-filter";

const MAX_PILLS = 4;

/**
 * "Only these lines" note for lists the Layers line filter narrows (Nearby, stop page).
 * Nothing renders without a filter, so lists look exactly as before.
 */
export function LineFilterNote() {
  const { filter, active, clear } = useLineFilter();
  if (!active) return null;
  const shown = filter.slice(0, MAX_PILLS);
  const more = filter.length - shown.length;
  return (
    <div class="line-filter-note" role="status">
      <span class="line-filter-note__label">Only</span>
      <span class="line-filter-note__routes">
        {shown.map((route) => (
          <RoutePill key={route} route={route} size="badge" />
        ))}
        {more > 0 ? <span class="line-filter-note__more">+{more}</span> : null}
      </span>
      <button type="button" class="line-filter-note__clear" onClick={clear}>
        {MAP_FILTER_SHOW_ALL_LABEL}
      </button>
    </div>
  );
}

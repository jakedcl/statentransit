import type { ComponentChildren } from "preact";
import { MAP_FILTER_SHOW_ALL_LABEL } from "@config/map-filter-ui";
import { IconStar } from "./ui/Icons";
import { useFavoritesOnly } from "../lib/favorites-only";
import { useTravelDirectionFilter } from "../lib/travel-direction-layer";
import { LineFilterNote } from "./LineFilterNote";

function FilterNote({
  testId,
  label,
  detail,
  onClear,
  clearLabel = MAP_FILTER_SHOW_ALL_LABEL,
}: {
  testId: string;
  label: string;
  detail: ComponentChildren;
  onClear: () => void;
  clearLabel?: string;
}) {
  return (
    <div class="line-filter-note" role="status" data-testid={testId}>
      <span class="line-filter-note__label">{label}</span>
      <span class="line-filter-note__routes">{detail}</span>
      <button type="button" class="line-filter-note__clear" onClick={onClear}>
        {clearLabel}
      </button>
    </div>
  );
}

function TravelDirectionFilterNote() {
  const { active, label, clear } = useTravelDirectionFilter();
  if (!active) return null;
  return (
    <FilterNote
      testId="travel-direction-filter-note"
      label="Direction"
      detail={label}
      onClear={clear}
      clearLabel="Show both"
    />
  );
}

function FavoritesOnlyFilterNote() {
  const { active, clear } = useFavoritesOnly();
  if (!active) return null;
  return (
    <FilterNote
      testId="favorites-only-filter-note"
      label="Map"
      detail={
        <>
          <IconStar filled class="line-filter-note__star" aria-hidden />
          Favorite lines only
        </>
      }
      onClear={clear}
    />
  );
}

/** Compact home/list reminders when map layer filters narrow what you see. */
export function MapFilterNotes() {
  return (
    <>
      <TravelDirectionFilterNote />
      <FavoritesOnlyFilterNote />
      <LineFilterNote />
    </>
  );
}
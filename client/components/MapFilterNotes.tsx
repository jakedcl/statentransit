import type { ComponentChildren } from "preact";
import { MAP_FILTER_SHOW_ALL_LABEL } from "@config/map-filter-ui";
import { IconStar } from "./ui/Icons";
import { useLineFilter } from "../lib/line-filter";
import { useFavoritesOnly } from "../lib/favorites-only";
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

function FavoritesOnlyFilterNote() {
  const { active, clear } = useFavoritesOnly();
  const { active: comparing } = useLineFilter();
  if (!active || comparing) return null;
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
      <FavoritesOnlyFilterNote />
      <LineFilterNote />
    </>
  );
}
import { LocateButton } from "./ui/LocateButton";
import { IconSearch } from "./ui/Icons";

/** Sticky planner entry with optional fresh-location control. */
export function WhereToBar({
  onLocate,
  locating,
}: {
  onLocate?: () => void;
  locating?: boolean;
}) {
  return (
    <div class="where-to-row">
      <a
        id="where-to"
        class="where-to-bar"
        href="/plan?to=1"
        aria-label="Plan a trip, choose destination"
      >
        <span class="search-field" aria-hidden="true">
          <span class="search-field__icon">
            <IconSearch />
          </span>
          <span class="search-field__body">
            <span class="search-field__label">To</span>
            <span class="where-to-bar__prompt">Where to?</span>
          </span>
        </span>
      </a>
      {onLocate ? (
        <LocateButton onClick={onLocate} locating={locating} />
      ) : null}
    </div>
  );
}
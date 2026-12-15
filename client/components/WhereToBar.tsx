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
  const link = (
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
  );

  if (!onLocate) return link;

  return (
    <div class="where-to-row">
      {link}
      <LocateButton onClick={onLocate} locating={locating} />
    </div>
  );
}
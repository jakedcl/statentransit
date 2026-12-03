import { IconSearch } from "./ui/Icons";

/** Sticky link to the planner with the destination field focused. */
export function WhereToBar() {
  return (
    <a
      id="where-to"
      class="where-to-bar"
      href="/plan?to=1"
      aria-label="Plan a trip, choose destination"
    >
      <span class="search-field" aria-hidden="true">
        <span class="search-field__icon"><IconSearch /></span>
        <span class="search-field__body">
          <span class="search-field__label">To</span>
          <span class="where-to-bar__prompt">Where to?</span>
        </span>
      </span>
    </a>
  );
}

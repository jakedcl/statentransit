import { IconSearch } from "./ui/Icons";
import { SearchField } from "./ui/SearchField";

/** Sticky destination search; opens trip planner with end field focused. */
export function WhereToBar() {
  return (
    <div
      class="where-to-bar"
      role="button"
      tabIndex={0}
      aria-label="Plan a trip, choose destination"
      onClick={() => window.location.assign("/plan?to=1")}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          window.location.assign("/plan?to=1");
        }
      }}
    >
      <SearchField
        id="where-to"
        placeholder="Where to?"
        value=""
        readOnly
        icon={<IconSearch />}
      />
    </div>
  );
}
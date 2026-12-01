import { IconSearch } from "./ui/Icons";
import { SearchField } from "./ui/SearchField";

/** Sticky destination search; opens trip planner with end field focused. */
export function WhereToBar() {
  return (
    <div class="where-to-bar">
      <SearchField
        id="where-to"
        placeholder="Where to?"
        value=""
        readOnly
        icon={<IconSearch />}
        onFocus={() => {
          window.location.assign("/plan?to=1");
        }}
      />
    </div>
  );
}
import { IconStar } from "./ui/Icons";
import { pop } from "../lib/motion";
import { useSavedStops } from "../lib/saved-stops";

/** Star toggle that saves a stop to the Saved row on the home view. 44px tap target. */
export function SaveStopButton({ stopId, name }: { stopId: string; name: string }) {
  const { isSaved, toggle } = useSavedStops();
  const saved = isSaved(stopId);
  const label = saved ? `Remove ${name} from saved stops` : `Save ${name}`;
  return (
    <button
      type="button"
      class={`icon-btn save-stop-btn${saved ? " save-stop-btn--on" : ""}`}
      aria-label={label}
      title={saved ? "Saved" : "Save stop"}
      aria-pressed={saved}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle({ stopId, name });
        if (!saved) pop(e.currentTarget.querySelector("svg"));
      }}
    >
      <IconStar filled={saved} />
    </button>
  );
}

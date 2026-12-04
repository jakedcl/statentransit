import { IconLocate } from "./Icons";

/** Blue compass control shared by Arrivals and trip planner. */
export function LocateButton({
  onClick,
  locating,
  label = "Update location",
}: {
  onClick: () => void;
  locating?: boolean;
  /** Accessible name when idle (Arrivals: update location; planner: use current location). */
  label?: string;
}) {
  return (
    <button
      type="button"
      class="locate-btn icon-btn"
      aria-label={locating ? "Locating…" : label}
      disabled={locating}
      onClick={(e) => {
        e.preventDefault();
        onClick();
      }}
    >
      <IconLocate />
    </button>
  );
}
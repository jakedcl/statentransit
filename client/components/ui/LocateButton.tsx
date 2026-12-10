import { IconLocate } from "./Icons";

/** Blue compass control shared by Arrivals and trip planner. */
export function LocateButton({
  onClick,
  locating,
  label = "Update location",
  surface = "accent",
}: {
  onClick: () => void;
  locating?: boolean;
  /** Accessible name when idle (Arrivals: update location; planner: use current location). */
  label?: string;
  /** `map` matches the shell map control column; default blue pill elsewhere. */
  surface?: "accent" | "map";
}) {
  const className =
    surface === "map" ? "map-controls__btn map-controls__btn--locate" : "locate-btn icon-btn";
  return (
    <button
      type="button"
      class={className}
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
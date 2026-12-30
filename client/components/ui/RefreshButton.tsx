import { spin } from "../../lib/motion";
import { IconRefresh } from "./Icons";

export function RefreshButton({
  label,
  loading,
  onClick,
}: {
  label: string;
  loading: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      class="icon-btn icon-btn--quiet"
      onClick={(e) => {
        spin(e.currentTarget.querySelector("svg"), 360);
        onClick();
      }}
      disabled={loading}
      aria-label={label}
      title={label}
    >
      <IconRefresh class={loading ? "icon-refresh--loading" : undefined} />
    </button>
  );
}

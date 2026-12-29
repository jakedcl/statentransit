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
      onClick={onClick}
      disabled={loading}
      aria-label={label}
      title={label}
    >
      <IconRefresh class={loading ? "icon-refresh--loading" : undefined} />
    </button>
  );
}

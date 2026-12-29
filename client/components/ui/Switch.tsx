/** Labelled on/off row. */
export function Switch({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      class="ui-switch"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
    >
      <span class="ui-switch__label">{label}</span>
      <span class="ui-switch__track" aria-hidden="true">
        <span class="ui-switch__thumb" />
      </span>
    </button>
  );
}

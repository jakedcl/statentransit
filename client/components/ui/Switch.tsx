/** Labelled on/off row. */
export function Switch({
  label,
  checked,
  onToggle,
  iconSrc,
  iconClass,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
  iconSrc?: string;
  iconClass?: string;
}) {
  return (
    <button
      type="button"
      class="ui-switch"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
    >
      <span class="ui-switch__label">
        {iconSrc ? (
          <img
            class={`ui-switch__icon${iconClass ? ` ${iconClass}` : ""}`}
            src={iconSrc}
            alt=""
          />
        ) : null}
        {label}
      </span>
      <span class="ui-switch__track" aria-hidden="true">
        <span class="ui-switch__thumb" />
      </span>
    </button>
  );
}

import type { ComponentChildren, TargetedEvent } from "preact";

export function SearchField({
  id,
  label,
  value,
  placeholder,
  icon,
  focused,
  onInput,
  onFocus,
  onIconClick,
  iconLabel,
  inputRef,
  autoFocus,
  readOnly,
  inputMode,
  onKeyDown,
  "aria-busy": ariaBusy,
}: {
  id: string;
  label?: string;
  value: string;
  placeholder?: string;
  icon: ComponentChildren;
  focused?: boolean;
  onInput?: (value: string) => void;
  onFocus?: () => void;
  onIconClick?: () => void;
  iconLabel?: string;
  inputRef?: (el: HTMLInputElement | null) => void;
  autoFocus?: boolean;
  readOnly?: boolean;
  inputMode?: HTMLInputElement["inputMode"];
  onKeyDown?: (e: TargetedEvent<HTMLInputElement, KeyboardEvent>) => void;
  "aria-busy"?: boolean;
}) {
  return (
    <div class={`search-field${focused ? " search-field--focused" : ""}`}>
      {onIconClick ? (
        <button
          type="button"
          class="search-field__icon-btn"
          aria-label={iconLabel ?? "Action"}
          title={iconLabel}
          onClick={onIconClick}
          disabled={ariaBusy}
        >
          {icon}
        </button>
      ) : (
        <span class="search-field__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <div class="search-field__body">
        {label ? (
          <span class="search-field__label" id={`${id}-label`}>
            {label}
          </span>
        ) : null}
        <input
          id={id}
          class="search-field__input"
          type="search"
          value={value}
          placeholder={placeholder}
          onInput={(e) => onInput?.((e.target as HTMLInputElement).value)}
          onFocus={onFocus}
          ref={inputRef}
          autoFocus={autoFocus}
          readOnly={readOnly}
          inputMode={inputMode}
          onKeyDown={onKeyDown}
          aria-busy={ariaBusy}
          aria-labelledby={label ? `${id}-label` : undefined}
          autocomplete="off"
        />
      </div>
    </div>
  );
}
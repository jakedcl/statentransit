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
  onBlur,
  listbox,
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
  onBlur?: (e: FocusEvent) => void;
  listbox?: { id: string; expanded: boolean; activeOptionId?: string };
  onIconClick?: () => void;
  iconLabel?: string;
  inputRef?: (el: HTMLInputElement | null) => void;
  autoFocus?: boolean;
  readOnly?: boolean;
  inputMode?: HTMLInputElement["inputMode"];
  onKeyDown?: (e: TargetedEvent<HTMLInputElement, KeyboardEvent>) => void;
  "aria-busy"?: boolean;
}) {
  const inputSemantics = listbox
    ? { type: "text", role: "combobox" } as const
    : { type: "search" } as const;
  const actionLabel = ariaBusy ? "Locating…" : iconLabel ?? "Action";
  return (
    <div class={`search-field${focused ? " search-field--focused" : ""}`}>
      {onIconClick ? (
        <button
          type="button"
          class="search-field__icon-btn"
          aria-label={actionLabel}
          title={actionLabel}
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
          <label class="search-field__label" htmlFor={id}>
            {label}
          </label>
        ) : null}
        <input
          id={id}
          class="search-field__input"
          {...inputSemantics}
          value={value}
          placeholder={placeholder}
          onInput={(e) => onInput?.((e.target as HTMLInputElement).value)}
          onFocus={onFocus}
          onBlur={onBlur}
          ref={inputRef}
          autoFocus={autoFocus}
          readOnly={readOnly}
          inputMode={inputMode}
          onKeyDown={onKeyDown}
          aria-busy={ariaBusy}
          aria-autocomplete={listbox ? "list" : undefined}
          aria-expanded={listbox?.expanded}
          aria-controls={listbox?.id}
          aria-activedescendant={listbox?.activeOptionId}
          autocomplete="off"
        />
      </div>
    </div>
  );
}

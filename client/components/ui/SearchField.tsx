import type { ComponentChildren } from "preact";

export function SearchField({
  id,
  label,
  value,
  placeholder,
  icon,
  focused,
  onInput,
  onFocus,
  inputRef,
  autoFocus,
  readOnly,
}: {
  id: string;
  label?: string;
  value: string;
  placeholder?: string;
  icon: ComponentChildren;
  focused?: boolean;
  onInput?: (value: string) => void;
  onFocus?: () => void;
  inputRef?: (el: HTMLInputElement | null) => void;
  autoFocus?: boolean;
  readOnly?: boolean;
}) {
  return (
    <div class={`search-field${focused ? " search-field--focused" : ""}`}>
      <span class="search-field__icon" aria-hidden="true">
        {icon}
      </span>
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
          aria-labelledby={label ? `${id}-label` : undefined}
          autocomplete="off"
        />
      </div>
    </div>
  );
}
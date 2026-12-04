import type { ComponentChildren } from "preact";

export function IconButton({
  label,
  children,
  class: className,
  onClick,
  onKeyDown,
  ...rest
}: {
  label: string;
  children: ComponentChildren;
  class?: string;
  onClick?: () => void;
  onKeyDown?: (event: KeyboardEvent) => void;
  disabled?: boolean;
  type?: "button";
}) {
  return (
    <button
      type="button"
      class={`icon-btn${className ? ` ${className}` : ""}`}
      aria-label={label}
      title={label}
      onClick={onClick}
      onKeyDown={(event) => {
        if (event.key === "Escape" && onClick) {
          event.preventDefault();
          onClick();
        }
        onKeyDown?.(event);
      }}
      {...rest}
    >
      {children}
    </button>
  );
}
import type { ComponentChildren } from "preact";

export function IconButton({
  label,
  children,
  class: className,
  ...rest
}: {
  label: string;
  children: ComponentChildren;
  class?: string;
  onClick?: () => void;
  disabled?: boolean;
  type?: "button";
}) {
  return (
    <button
      type="button"
      class={`icon-btn${className ? ` ${className}` : ""}`}
      aria-label={label}
      title={label}
      {...rest}
    >
      {children}
    </button>
  );
}
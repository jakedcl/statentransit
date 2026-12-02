import type { ComponentChildren } from "preact";

type Variant = "primary" | "secondary";

export function Button({
  children,
  variant = "primary",
  type = "button",
  class: className,
  ...rest
}: {
  children: ComponentChildren;
  variant?: Variant;
  type?: "button" | "submit";
  class?: string;
  onClick?: (e: MouseEvent) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type={type}
      class={`ui-btn ui-btn--${variant}${className ? ` ${className}` : ""}`}
      {...rest}
    >
      {children}
    </button>
  );
}
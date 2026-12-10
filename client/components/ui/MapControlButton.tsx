import type { ComponentChildren } from "preact";

/** Shared chrome for shell map controls (layers, zoom, compass, locate). */
export function MapControlButton({
  label,
  children,
  class: className,
  id,
  expanded,
  controls,
  onClick,
  disabled,
  hidden,
  style,
}: {
  label: string;
  children: ComponentChildren;
  class?: string;
  id?: string;
  expanded?: boolean;
  controls?: string;
  onClick?: () => void;
  disabled?: boolean;
  hidden?: boolean;
  style?: string;
}) {
  if (hidden) return null;
  return (
    <button
      type="button"
      id={id}
      class={`map-controls__btn${className ? ` ${className}` : ""}`}
      aria-label={label}
      title={label}
      aria-expanded={expanded}
      aria-controls={controls}
      disabled={disabled}
      style={style}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
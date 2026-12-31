import type { ComponentChildren, Ref } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { RoutePill, RoutePillButton } from "./ui/RoutePill";
import { IconStar } from "./ui/Icons";
import { IconClose } from "../shell/shell-icons";
import type { RouteLineDisplayContext } from "../lib/route-line-display";
import type { RoutePillTone } from "../lib/route-display";

function linePillTone(route: string, display: RouteLineDisplayContext): RoutePillTone {
  // Keep the route recognizable in the chooser even when its map stroke is grey.
  if (display.focusRoute === route || display.picked.includes(route)) return "default";
  if (display.showAllRouteColors || !display.activeRoutes || display.activeRoutes.has(route)) {
    return "default";
  }
  return "idle-colored";
}

function idleTitle(route: string, display: RouteLineDisplayContext): string | undefined {
  if (display.activeRoutes === null) return "Service status unavailable";
  if (!display.activeRoutes.has(route)) return "No service expected in the next hour";
  return undefined;
}

/** One SIM line as a round route-colored chip (Layers legend, line picker). */
export function LineChip({
  route,
  selected,
  dimmed,
  display,
  starred,
  label,
  onSelect,
  onLongPress,
}: {
  route: string;
  selected: boolean;
  dimmed: boolean;
  display: RouteLineDisplayContext;
  starred?: boolean;
  /** Accessible name; defaults to the route-highlight wording. */
  label?: string;
  onSelect: (route: string) => void;
  onLongPress?: (route: string) => void;
}) {
  return (
    <span class={`layers-line-chip${starred ? " layers-line-chip--starred" : ""}`}>
      {starred ? (
        <span class="layers-line-chip__star" aria-hidden="true">
          <IconStar filled />
        </span>
      ) : null}
      {selected && display.picked.includes(route) ? <span class="layers-line-chip__check" aria-hidden="true">✓</span> : null}
      <RoutePillButton
        route={route}
        size="chip"
        tone={linePillTone(route, display)}
        class={display.focusRoute === route ? "layers-line--focused" : ""}
        selected={selected}
        dimmed={dimmed}
        title={idleTitle(route, display)}
        aria-label={label}
        onClick={() => onSelect(route)}
        onLongPress={onLongPress ? () => onLongPress(route) : undefined}
      />
    </span>
  );
}

/** Non-interactive chip for previews (the Layers legend button). */
export function LineSwatch({
  route,
  dimmed,
  display,
  starred,
}: {
  route: string;
  dimmed: boolean;
  display: RouteLineDisplayContext;
  starred?: boolean;
}) {
  return (
    <span class={`layers-line-chip${starred ? " layers-line-chip--starred" : ""}`}>
      {starred ? (
        <span class="layers-line-chip__star" aria-hidden="true">
          <IconStar filled />
        </span>
      ) : null}
      <RoutePill
        route={route}
        size="chip"
        markerLabel
        tone={linePillTone(route, display)}
        class={dimmed ? "layers-line--swatch layers-line--dimmed" : "layers-line--swatch"}
      />
    </span>
  );
}

export type LinePickerPlacement =
  /** Phones: a card docked just above the sheet (where the Layers card sits). */
  | { kind: "dock" }
  /** Same spot as the Layers card on every screen size (it replaces it). */
  | { kind: "layers" }
  /** Desktop: a popover at the tapped point. */
  | { kind: "anchored"; left: number; top: number };

/**
 * The one SIM line picker. `single` picks one line (the map's "Which line?" chooser for
 * overlapping lines); `multi` toggles lines on and off (the Layers line filter).
 * Escape calls `onClose`.
 */
export function LinePicker({
  id,
  title,
  label,
  mode,
  routes,
  display,
  starred,
  isSelected,
  isDimmed,
  chipLabel,
  onChip,
  onLongPress,
  onClose,
  closeLabel,
  placement,
  closeText,
  headerActions,
  hint,
  pickerRef,
  autoFocus,
  closing,
}: {
  id?: string;
  title: string;
  /** Accessible group name. */
  label: string;
  mode: "single" | "multi";
  routes: readonly string[];
  display: RouteLineDisplayContext;
  starred?: ReadonlySet<string>;
  isSelected: (route: string) => boolean;
  isDimmed?: (route: string) => boolean;
  chipLabel?: (route: string) => string;
  onChip: (route: string) => void;
  onLongPress?: (route: string) => void;
  onClose: () => void;
  closeLabel: string;
  /** Text close button ("Done") instead of the X icon. */
  closeText?: string;
  /** Extra header buttons, before the close button. */
  headerActions?: ComponentChildren;
  placement: LinePickerPlacement;
  hint?: ComponentChildren;
  pickerRef?: Ref<HTMLDivElement>;
  autoFocus?: boolean;
  /** On its way out (see `useLingering`). */
  closing?: boolean;
}) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const localRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (autoFocus) localRef.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  const style =
    placement.kind === "anchored"
      ? { left: `${placement.left}px`, top: `${placement.top}px` }
      : undefined;

  return (
    <div
      id={id}
      ref={(el) => {
        localRef.current = el;
        if (typeof pickerRef === "function") pickerRef(el);
        else if (pickerRef) pickerRef.current = el;
      }}
      class={`line-choice line-choice--${placement.kind} line-choice--${mode}`}
      role="group"
      aria-label={label}
      tabIndex={-1}
      style={style}
      data-closing={closing ? "" : undefined}
      inert={closing}
    >
      <div class="line-choice__head">
        <p class="line-choice__title">{title}</p>
        {headerActions}
        {closeText ? (
          <button
            type="button"
            class="line-choice__text-btn line-choice__done"
            aria-label={closeLabel}
            onClick={onClose}
          >
            {closeText}
          </button>
        ) : (
          <button
            type="button"
            class="icon-btn line-choice__close"
            aria-label={closeLabel}
            onClick={onClose}
          >
            <IconClose />
          </button>
        )}
      </div>
      {hint ? <p class="line-choice__hint">{hint}</p> : null}
      <div class="line-choice__routes">
        {routes.map((route) => (
          <LineChip
            key={route}
            route={route}
            selected={isSelected(route)}
            dimmed={isDimmed?.(route) ?? false}
            display={display}
            starred={starred?.has(route)}
            label={chipLabel?.(route)}
            onSelect={onChip}
            onLongPress={onLongPress}
          />
        ))}
      </div>
    </div>
  );
}

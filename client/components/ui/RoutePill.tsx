import { useRef } from "preact/hooks";
import {
  routeMarkerLabel,
  routeMarkerLabelSizeClass,
} from "@config/route-marker-label";
import { routePageHref } from "../../lib/route-hrefs";
import { routePillColors, type RoutePillTone } from "../../lib/route-pill-style";

export type RoutePillSize = "badge" | "header" | "bullet" | "also" | "chip";

const SIZE_LEGACY: Record<RoutePillSize, string> = {
  badge: "route-badge",
  header: "route-badge route-badge--route-header",
  bullet: "route-bullet route-bullet--express",
  also: "stop-also-routes__pill",
  chip: "layers-line",
};

type RoutePillBaseProps = {
  route: string;
  size?: RoutePillSize;
  tone?: RoutePillTone;
  /** Compact marker label (3C, 33C) instead of full short name. */
  markerLabel?: boolean;
  class?: string;
  children?: string;
};

function pillLabel(
  route: string,
  markerLabel: boolean,
  children?: string,
): string {
  if (children != null) return children;
  if (markerLabel) {
    const compact = routeMarkerLabel(route);
    return compact || route;
  }
  return route;
}

function pillClasses(
  size: RoutePillSize,
  tone: RoutePillTone,
  extra?: string,
): string {
  const parts = [
    "route-pill",
    `route-pill--${size}`,
    SIZE_LEGACY[size],
    tone === "muted" ? "route-pill--muted route-bullet--idle" : "",
    tone === "inactive" ? "route-pill--inactive layers-line--idle" : "",
    tone === "idle-colored" ? "route-pill--faded layers-line--faded" : "",
    extra ?? "",
  ];
  return parts.filter(Boolean).join(" ");
}

function labelTypographyClasses(text: string, size: RoutePillSize): string {
  const tight = routeMarkerLabelSizeClass(text);
  return [
    "route-pill__label",
    size === "chip" ? "layers-line__label" : "",
    tight,
  ]
    .filter(Boolean)
    .join(" ");
}

function pillStyle(
  route: string,
  tone: RoutePillTone,
): Record<string, string | undefined> {
  const { background, color, routeColor } = routePillColors(route, tone);
  return {
    background,
    color,
    borderColor: background,
    "--route-color": routeColor,
  };
}

function inlinePillClass(
  size: RoutePillSize,
  tone: RoutePillTone,
  text: string,
  extra?: string,
): string {
  return pillClasses(
    size,
    tone,
    `${labelTypographyClasses(text, size)}${extra ? ` ${extra}` : ""}`,
  );
}

function ChipLabel({
  text,
  hideFromA11yTree,
}: {
  text: string;
  hideFromA11yTree?: boolean;
}) {
  const labelClass = labelTypographyClasses(text, "chip");
  return (
    <span class={labelClass} aria-hidden={hideFromA11yTree ? true : undefined}>
      {text}
    </span>
  );
}

/** Shared route-colored pill/badge (map palette + marker typography). */
export function RoutePill({
  route,
  size = "badge",
  tone = "default",
  markerLabel = false,
  class: className,
  children,
}: RoutePillBaseProps) {
  const text = pillLabel(route, markerLabel, children);
  return (
    <span
      class={inlinePillClass(size, tone, text, className)}
      style={pillStyle(route, tone)}
      data-route={route}
    >
      {text}
    </span>
  );
}

export function RoutePillLink({
  route,
  size = "badge",
  tone = "default",
  markerLabel = false,
  class: className,
  href,
  running = true,
  id,
  "aria-label": ariaLabel,
}: RoutePillBaseProps & {
  href?: string;
  running?: boolean;
  id?: string;
  "aria-label"?: string;
}) {
  const text = pillLabel(route, markerLabel);
  const resolvedTone: RoutePillTone = running ? tone : "muted";
  const classes = inlinePillClass(size, resolvedTone, text, className);
  const style = pillStyle(route, resolvedTone);
  const pageHref = href ?? routePageHref(route);
  const a11y =
    ariaLabel ??
    `Route ${route}${running ? "" : ", not running now"}`;

  if (size === "bullet") {
    return (
      <a
        id={id}
        href={pageHref}
        class={`route-bullet-link${className ? ` ${className}` : ""}`}
        aria-label={a11y}
      >
        <span class={classes} style={style} data-route={route}>
          {text}
        </span>
      </a>
    );
  }

  if (size === "badge") {
    return (
      <a
        id={id}
        href={pageHref}
        class={`route-badge-link${className ? ` ${className}` : ""}`}
        aria-label={a11y}
      >
        <span class={classes} style={style} data-route={route}>
          {text}
        </span>
      </a>
    );
  }

  return (
    <a
      id={id}
      href={pageHref}
      class={classes}
      style={style}
      aria-label={a11y}
      data-route={route}
    >
      {text}
    </a>
  );
}

const LONG_PRESS_MS = 520;

export function RoutePillButton({
  route,
  size = "chip",
  tone = "default",
  markerLabel = true,
  class: className,
  selected,
  dimmed,
  inactive,
  onClick,
  onLongPress,
  "aria-label": ariaLabel,
  title,
}: RoutePillBaseProps & {
  selected?: boolean;
  dimmed?: boolean;
  inactive?: boolean;
  onClick?: () => void;
  onLongPress?: () => void;
  "aria-label"?: string;
  title?: string;
}) {
  const resolvedTone: RoutePillTone = inactive ? "inactive" : tone;
  const text = pillLabel(route, markerLabel);
  const state = selected
    ? " layers-line--selected"
    : dimmed
      ? " layers-line--dimmed"
      : "";
  const longPressRef = useRef<number | undefined>(undefined);
  const longPressFiredRef = useRef(false);

  const clearLongPress = () => {
    if (longPressRef.current !== undefined) {
      window.clearTimeout(longPressRef.current);
      longPressRef.current = undefined;
    }
  };

  return (
    <button
      type="button"
      class={pillClasses(size, resolvedTone, `${className ?? ""}${state}`)}
      style={pillStyle(route, resolvedTone)}
      aria-pressed={selected}
      aria-label={ariaLabel ?? `Highlight ${route} on the map`}
      title={title}
      onClick={(e) => {
        if (longPressFiredRef.current) {
          longPressFiredRef.current = false;
          e.preventDefault();
          return;
        }
        onClick?.();
      }}
      onPointerDown={() => {
        if (!onLongPress) return;
        longPressFiredRef.current = false;
        clearLongPress();
        longPressRef.current = window.setTimeout(() => {
          longPressFiredRef.current = true;
          onLongPress();
        }, LONG_PRESS_MS);
      }}
      onPointerUp={clearLongPress}
      onPointerCancel={clearLongPress}
      onPointerLeave={clearLongPress}
    >
      <ChipLabel text={text} hideFromA11yTree />
    </button>
  );
}
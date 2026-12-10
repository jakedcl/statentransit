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
    extra ?? "",
  ];
  return parts.filter(Boolean).join(" ");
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

function PillLabel({
  text,
  size,
  hideFromA11yTree,
}: {
  text: string;
  size: RoutePillSize;
  hideFromA11yTree?: boolean;
}) {
  const tight = routeMarkerLabelSizeClass(text);
  const labelClass = [
    "route-pill__label",
    size === "chip" ? "layers-line__label" : "",
    tight,
  ]
    .filter(Boolean)
    .join(" ");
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
    <span class={pillClasses(size, tone, className)} style={pillStyle(route, tone)}>
      <PillLabel text={text} size={size} />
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
  const bulletLarge = size === "bullet" ? " route-bullet--lg" : "";
  const resolvedTone: RoutePillTone = running ? tone : "muted";
  const classes = pillClasses(size, resolvedTone, `${className ?? ""}${bulletLarge}`);
  const style = pillStyle(route, resolvedTone);
  const label = <PillLabel text={text} size={size} />;
  const pageHref = href ?? routePageHref(route);
  const a11y =
    ariaLabel ??
    `Route ${route}${running ? "" : ", not running now"}`;

  if (size === "badge") {
    return (
      <a
        id={id}
        href={pageHref}
        class={`route-badge-link${className ? ` ${className}` : ""}`}
        aria-label={a11y}
      >
        <span class={classes} style={style}>
          {label}
        </span>
      </a>
    );
  }

  return (
    <a id={id} href={pageHref} class={classes} style={style} aria-label={a11y}>
      {label}
    </a>
  );
}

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
  "aria-label": ariaLabel,
  title,
}: RoutePillBaseProps & {
  selected?: boolean;
  dimmed?: boolean;
  inactive?: boolean;
  onClick?: () => void;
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
  return (
    <button
      type="button"
      class={pillClasses(size, resolvedTone, `${className ?? ""}${state}`)}
      style={pillStyle(route, resolvedTone)}
      aria-pressed={selected}
      aria-label={ariaLabel ?? `Highlight ${route} on the map`}
      title={title}
      onClick={onClick}
    >
      <PillLabel text={text} size={size} hideFromA11yTree />
    </button>
  );
}
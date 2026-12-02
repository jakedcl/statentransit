import { RouteBadge } from "./ui/RouteBadge";

export function RouteBullet({
  route,
  running = true,
}: {
  route: string;
  large?: boolean;
  running?: boolean;
}) {
  return (
    <span aria-label={`Route ${route}${running ? "" : ", not running now"}`}>
      <RouteBadge route={route} class={running ? undefined : "route-badge--idle"} />
    </span>
  );
}
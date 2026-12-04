import { RouteBadgeLink } from "./ui/RouteBadgeLink";

export function RouteBullet({
  route,
  running = true,
}: {
  route: string;
  large?: boolean;
  running?: boolean;
}) {
  return <RouteBadgeLink route={route} idle={!running} />;
}
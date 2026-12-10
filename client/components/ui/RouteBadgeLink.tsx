import { RoutePillLink } from "./RoutePill";

export { routePageHref } from "../../lib/route-hrefs";

export function RouteBadgeLink({
  route,
  class: className,
  idle,
  id,
}: {
  route: string;
  class?: string;
  idle?: boolean;
  id?: string;
}) {
  return (
    <RoutePillLink
      id={id}
      route={route}
      size="badge"
      tone={idle ? "muted" : "default"}
      class={className}
      running={!idle}
    />
  );
}
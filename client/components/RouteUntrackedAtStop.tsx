import { RoutePillLink } from "./ui/RoutePill";

export function RouteUntrackedAtStop({ route }: { route: string }) {
  return (
    <article class="route-at-stop route-at-stop--untracked">
      <div class="route-at-stop-head">
        <RoutePillLink route={route} size="bullet" />
      </div>
      <p class="route-untracked-msg">Running — next bus not tracked yet</p>
    </article>
  );
}
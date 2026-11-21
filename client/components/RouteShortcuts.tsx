import { DEFAULT_ROUTE_SHORTCUTS } from "@config/favorites";
import { Link } from "wouter";

export function RouteShortcuts() {
  return (
    <section>
      <h2 class="section-title">Your routes</h2>
      <div class="route-shortcuts">
        {DEFAULT_ROUTE_SHORTCUTS.map((route) => (
          <Link key={route} href={`/route/${route}`} class="route-pill">
            {route}
          </Link>
        ))}
      </div>
    </section>
  );
}
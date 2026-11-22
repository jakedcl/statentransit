import { DEFAULT_ROUTE_SHORTCUTS } from "@config/favorites";
import { Link } from "wouter";
import { RouteBullet } from "./RouteBullet";

export function RouteShortcuts() {
  return (
    <section class="shortcuts-section" aria-label="Your routes">
      <h2 class="section-title">Your routes</h2>
      <div class="route-shortcuts">
        {DEFAULT_ROUTE_SHORTCUTS.map((route) => (
          <Link key={route} href={`/route/${route}`} class="shortcut-link">
            <RouteBullet route={route} large />
          </Link>
        ))}
      </div>
    </section>
  );
}
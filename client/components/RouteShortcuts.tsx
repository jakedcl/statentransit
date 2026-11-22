import { DEFAULT_ROUTE_SHORTCUTS, type CommuteDirection } from "@config/favorites";
import { useEffect, useMemo, useState } from "preact/hooks";
import { Link } from "wouter";
import { fetchBusAlerts, fetchRoutesStatus } from "../lib/api";
import type { ServiceAlert } from "../lib/types";
import { shortcutScheduleLabel } from "../lib/route-status-label";
import type { RouteStatusItem } from "../lib/types";
import { RouteBullet } from "./RouteBullet";
import { ShortcutAlertPill } from "./ShortcutAlertPill";

export function RouteShortcuts({ direction }: { direction: CommuteDirection }) {
  const [statusByRoute, setStatusByRoute] = useState<
    Record<string, RouteStatusItem>
  >({});
  const [alertsByRoute, setAlertsByRoute] = useState<
    Record<string, ServiceAlert[]>
  >({});

  useEffect(() => {
    void fetchRoutesStatus(direction)
      .then((payload) => {
        const map: Record<string, RouteStatusItem> = {};
        for (const r of payload.routes) map[r.shortName] = r;
        setStatusByRoute(map);
      })
      .catch(() => undefined);
    void fetchBusAlerts()
      .then((payload) => {
        const map: Record<string, ServiceAlert[]> = {};
        for (const alert of payload.alerts) {
          for (const route of alert.affectedLineRefs) {
            const key = route.toUpperCase();
            const bucket = map[key] ?? [];
            bucket.push(alert);
            map[key] = bucket;
          }
        }
        setAlertsByRoute(map);
      })
      .catch(() => undefined);
  }, [direction]);

  const orderedRoutes = useMemo(() => {
    const list = [...DEFAULT_ROUTE_SHORTCUTS];
    return list.sort((a, b) => {
      const ar = statusByRoute[a]?.running ? 1 : 0;
      const br = statusByRoute[b]?.running ? 1 : 0;
      if (ar !== br) return br - ar;
      return list.indexOf(a) - list.indexOf(b);
    });
  }, [statusByRoute]);

  return (
    <section class="shortcuts-section" aria-label="Your routes">
      <h2 class="section-title">Your routes</h2>
      <div class="route-shortcuts">
        {orderedRoutes.map((route) => {
          const status = statusByRoute[route];
          const running = status?.running ?? true;
          const sub = running
            ? null
            : shortcutScheduleLabel(status?.firstBusLabel ?? null);
          const routeAlerts = alertsByRoute[route] ?? [];
          return (
            <span key={route} class="shortcut-cell">
              <Link
                href={`/route/${route}`}
                class={`shortcut-link ${running ? "shortcut-link--active" : "shortcut-link--idle"}`}
              >
                <RouteBullet route={route} large running={running} />
                {sub ? <span class="shortcut-sub">{sub}</span> : null}
              </Link>
              {routeAlerts.length ? (
                <ShortcutAlertPill route={route} alerts={routeAlerts} />
              ) : null}
            </span>
          );
        })}
      </div>
    </section>
  );
}
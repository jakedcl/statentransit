import { useLocation } from "wouter";

export function SiteNav() {
  const [path] = useLocation();
  const arrivalsCurrent = path === "/";
  const planCurrent = path === "/plan";
  const mapCurrent = path === "/map";

  return (
    <nav class="site-nav" aria-label="Site">
      <a
        href="/"
        class="site-nav-link"
        aria-current={arrivalsCurrent ? "page" : undefined}
      >
        Arrivals
      </a>
      <a
        href="/plan"
        class="site-nav-link"
        aria-current={planCurrent ? "page" : undefined}
      >
        Plan trip
      </a>
      <a
        href="/map"
        class="site-nav-link"
        aria-current={mapCurrent ? "page" : undefined}
      >
        Map
      </a>
    </nav>
  );
}
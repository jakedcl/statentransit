import { useLocation } from "wouter";
import { NavPill } from "./NavPill";

export function Header() {
  const [path] = useLocation();
  return (
    <header class="st-header">
      <a href="/" class="st-header__brand" aria-label="ST, Staten Transit home">
        <span class="st-header__mark" aria-hidden="true">
          ST
        </span>
        <span class="st-header__wordmark">Staten Transit</span>
      </a>
      <nav class="st-header__nav" aria-label="Site">
        <NavPill href="/" label="Arrivals" active={path === "/"} />
        <NavPill href="/plan" label="Plan trip" active={path === "/plan"} />
        <NavPill href="/map" label="Map" active={path === "/map"} />
      </nav>
    </header>
  );
}
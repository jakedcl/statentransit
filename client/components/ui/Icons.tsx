import type { JSX } from "preact";

type IconProps = { class?: string; "aria-hidden"?: boolean };

const base = {
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

function Svg(props: IconProps & { children: JSX.Element | JSX.Element[] }) {
  return (
    <svg {...base} class={props.class} aria-hidden={props["aria-hidden"] ?? true}>
      {props.children}
    </svg>
  );
}

export function IconSearch(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.35-4.35" />
    </Svg>
  );
}

/** Crosshair / gun-sight (LocateFixed-style), shared by Arrivals and planner. */
export function IconLocate(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
    </Svg>
  );
}

/** Up/down swap (ArrowUpDown-style). */
export function IconSwap(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m21 16-4 4-4-4" />
      <path d="M17 20V4" />
      <path d="m3 8 4-4 4 4" />
      <path d="M7 4v16" />
    </Svg>
  );
}

export function IconWalk(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="5" r="1.5" fill="currentColor" stroke="none" />
      <path d="M10 22v-6l-3-4" />
      <path d="M14 22v-6l3-4" />
      <path d="M9 12 12 10l3 2" />
    </Svg>
  );
}

export function IconBus(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M8 6v6" />
      <path d="M16 6v6" />
      <rect x="4" y="4" width="16" height="14" rx="2" />
      <path d="M4 12h16" />
      <circle cx="7.5" cy="20" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="16.5" cy="20" r="1.5" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function IconChevronUp(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m18 15-6-6-6 6" />
    </Svg>
  );
}

export function IconX(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </Svg>
  );
}

export function IconWifiOff(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 20h.01" />
      <path d="M8.5 16.429a5 5 0 0 1 7 0" />
      <path d="M5 12.859a10 10 0 0 1 5.17-2.69" />
      <path d="M19 12.859a10 10 0 0 0-2.007-1.523" />
      <path d="M2 8.82a15 15 0 0 1 4.288-1.392" />
      <path d="M22 8.82a15 15 0 0 0-11.288-1.392" />
      <path d="m2 2 20 20" />
    </Svg>
  );
}

export function IconMaximize(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M8 3H5a2 2 0 0 0-2 2v3" />
      <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
      <path d="M3 16v3a2 2 0 0 0 2 2h3" />
      <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
    </Svg>
  );
}
/** Star: outline by default, filled when `filled` (saved). */
export function IconStar(p: IconProps & { filled?: boolean }) {
  return (
    <Svg {...p}>
      <path
        d="M12 2.5l2.95 6 6.55.95-4.75 4.62 1.12 6.53L12 17.5l-5.87 3.1 1.12-6.53L2.5 9.45l6.55-.95z"
        fill={p.filled ? "currentColor" : "none"}
      />
    </Svg>
  );
}

export function IconRefresh(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M21 12a9 9 0 1 1-2.64-6.36L21 8" />
      <path d="M21 3v5h-5" />
    </Svg>
  );
}

export function IconClock(p: IconProps) {
  return <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 6.5V12l3.5 2" /></Svg>;
}

export function IconSkyline(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M2 21h20M4 21V10h5m0 11V5h6v16m0-9h5v9M12 5V2" />
    </Svg>
  );
}

export function IconPin(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
      <circle cx="12" cy="10" r="2.5" />
    </Svg>
  );
}

export function IconCheck(p: IconProps) {
  return <Svg {...p}><path d="m5 12 4 4L19 6" /></Svg>;
}

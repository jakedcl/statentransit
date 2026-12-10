import type { JSX } from "preact";

function Svg({ children }: { children: JSX.Element | JSX.Element[] }) {
  return (
    <svg
      width={20}
      height={20}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width={2}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function IconLayers() {
  return (
    <Svg>
      <path d="m12 3 9 5-9 5-9-5 9-5Z" />
      <path d="m3 13 9 5 9-5" />
    </Svg>
  );
}

export function IconArrowLeft() {
  return (
    <Svg>
      <path d="M19 12H5" />
      <path d="m12 19-7-7 7-7" />
    </Svg>
  );
}

export function IconClose() {
  return (
    <Svg>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </Svg>
  );
}

export function IconPlus() {
  return (
    <Svg>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </Svg>
  );
}

export function IconMinus() {
  return (
    <Svg>
      <path d="M5 12h14" />
    </Svg>
  );
}

/** North-pointing compass needle (rotates with map bearing). */
export function IconCompass() {
  return (
    <Svg>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 6v2" />
      <path d="m12 8 3 7h-6l3-7Z" fill="currentColor" stroke="none" />
    </Svg>
  );
}

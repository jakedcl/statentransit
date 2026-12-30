import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { BrandWordmark } from "../components/BrandWordmark";
import {
  EMBED_DESIGN_HEIGHT,
  EMBED_DESIGN_WIDTH,
} from "../lib/embed-mode";

function computeEmbedScale(viewportW: number, viewportH: number): number {
  if (viewportW <= 0 || viewportH <= 0) return 1;
  return Math.min(viewportW / EMBED_DESIGN_WIDTH, viewportH / EMBED_DESIGN_HEIGHT, 1);
}

/** Uniformly scales a full desktop SimBus shell to fit the iframe viewport. */
export function EmbedScaleRoot({ children }: { children: ComponentChildren }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const sync = () => setScale(computeEmbedScale(host.clientWidth, host.clientHeight));
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(host);
    window.addEventListener("resize", sync);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", sync);
    };
  }, []);

  return (
    <div class="embed-root" ref={hostRef}>
      <a
        class="embed-wordmark"
        href="https://simbus.app"
        target="_blank"
        rel="noopener noreferrer"
      >
        <BrandWordmark />
      </a>
      <div
        class="embed-scale"
        style={{ transform: `scale(${scale})`, width: EMBED_DESIGN_WIDTH, height: EMBED_DESIGN_HEIGHT }}
      >
        <div
          class="embed-stage"
          style={{ width: EMBED_DESIGN_WIDTH, height: EMBED_DESIGN_HEIGHT }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
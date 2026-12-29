import type { ComponentType } from "preact";
import { lazy } from "preact/compat";

/**
 * A lazy page that can be fetched ahead of time. Once loaded it renders in the same frame as
 * the tap; `lazy` alone always shows the fallback first.
 */
export function preloadable(load: () => Promise<ComponentType>): ComponentType & {
  preload: () => Promise<unknown>;
} {
  let Loaded: ComponentType | null = null;
  let pending: Promise<{ default: ComponentType }> | null = null;
  const start = () =>
    (pending ??= load().then(
      (component) => {
        Loaded = component;
        return { default: component };
      },
      (error: unknown) => {
        pending = null;
        throw error;
      },
    ));
  const Lazy = lazy(start);
  function Page() {
    return Loaded ? <Loaded /> : <Lazy />;
  }
  return Object.assign(Page, { preload: () => start().catch(() => undefined) });
}

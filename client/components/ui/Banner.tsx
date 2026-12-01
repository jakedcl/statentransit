import type { ComponentChildren } from "preact";

export function Banner({ children }: { children: ComponentChildren }) {
  return <div class="ui-banner" role="status">{children}</div>;
}
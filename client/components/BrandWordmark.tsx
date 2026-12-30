import { SITE_TAGLINE } from "@config/site-share";

/** SimBus Live lockup: SIMBUS + Live badge, optional tagline (coach brand). */
export function BrandWordmark({
  tagline = false,
  badge = "Live",
  class: className,
}: {
  tagline?: boolean;
  badge?: string;
  class?: string;
}) {
  return (
    <span class={`brand-wordmark${className ? ` ${className}` : ""}`}>
      <span class="brand-wordmark__lockup">
        <span class="brand-wordmark__name" aria-hidden="true">
          SIMBUS
        </span>
        <span class="brand-wordmark__live">{badge}</span>
      </span>
      {tagline ? (
        <span class="brand-wordmark__tagline">{SITE_TAGLINE}</span>
      ) : null}
    </span>
  );
}
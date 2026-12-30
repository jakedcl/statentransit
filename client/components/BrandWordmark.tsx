import { SITE_TAGLINE } from "@config/site-share";

/** SimBus Live lockup: SIMBUS + Live badge, optional tagline (coach brand). */
export function BrandWordmark({
  tagline = false,
  class: className,
}: {
  tagline?: boolean;
  class?: string;
}) {
  return (
    <span class={`brand-wordmark${className ? ` ${className}` : ""}`}>
      <span class="brand-wordmark__lockup">
        <span class="brand-wordmark__name" aria-hidden="true">
          SIMBUS
        </span>
        <span class="brand-wordmark__live">Live</span>
      </span>
      {tagline ? (
        <span class="brand-wordmark__tagline">{SITE_TAGLINE}</span>
      ) : null}
    </span>
  );
}
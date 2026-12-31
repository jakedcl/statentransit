/**
 * Share / SEO copy and URLs — single source for the HTML head (Vite inject) and tests.
 */

export const SITE_ORIGIN = "https://simbus.app";
export const CANONICAL_URL = `${SITE_ORIGIN}/`;

export const SITE_TITLE = "SimBus: live Staten Island express buses and ferries";
export const SITE_DESCRIPTION =
  "See when your Staten Island SIM bus is coming, plus Staten Island Ferry and NYC Ferry times. Unofficial, not run by the MTA, NYC DOT, or NYC Ferry.";

/** One line beside the wordmark on the home screen (no second “Live”). */
export const SITE_TAGLINE = "Staten Island buses and ferries";

/** Short brand for in-app document.title suffixes and og:site_name. */
export const SITE_BRAND = "SimBus";

export const OG_IMAGE_PATH = "/og.png";
export const OG_IMAGE_URL = `${SITE_ORIGIN}${OG_IMAGE_PATH}`;
export const OG_TYPE = "website";

export const TWITTER_CARD = "summary_large_image";

export type HtmlTagInjection = {
  tag: string;
  attrs?: Record<string, string | boolean | undefined>;
  children?: string;
  injectTo?: "head" | "body" | "head-prepend";
};

/** Tags injected into client/index.html at dev and build time. */
export function shareMetaTags(): HtmlTagInjection[] {
  return [
    { tag: "title", children: SITE_TITLE },
    {
      tag: "meta",
      attrs: { name: "description", content: SITE_DESCRIPTION },
    },
    { tag: "link", attrs: { rel: "canonical", href: CANONICAL_URL } },
    {
      tag: "meta",
      attrs: { property: "og:title", content: SITE_TITLE },
    },
    {
      tag: "meta",
      attrs: { property: "og:description", content: SITE_DESCRIPTION },
    },
    { tag: "meta", attrs: { property: "og:url", content: CANONICAL_URL } },
    { tag: "meta", attrs: { property: "og:type", content: OG_TYPE } },
    {
      tag: "meta",
      attrs: { property: "og:site_name", content: SITE_BRAND },
    },
    {
      tag: "meta",
      attrs: { property: "og:image", content: OG_IMAGE_URL },
    },
    {
      tag: "meta",
      attrs: { name: "twitter:card", content: TWITTER_CARD },
    },
    {
      tag: "meta",
      attrs: { name: "twitter:title", content: SITE_TITLE },
    },
    {
      tag: "meta",
      attrs: { name: "twitter:description", content: SITE_DESCRIPTION },
    },
    {
      tag: "meta",
      attrs: { name: "twitter:image", content: OG_IMAGE_URL },
    },
  ];
}
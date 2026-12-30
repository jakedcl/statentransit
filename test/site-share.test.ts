import { describe, expect, it } from "vitest";

import {
  CANONICAL_URL,
  OG_IMAGE_URL,
  SITE_DESCRIPTION,
  SITE_TITLE,
  shareMetaTags,
} from "../config/site-share.ts";

function tagContent(
  tags: ReturnType<typeof shareMetaTags>,
  key: "name" | "property" | "rel",
  value: string,
): string | undefined {
  for (const t of tags) {
    if (key === "rel" && t.tag === "link" && t.attrs?.rel === value) {
      return String(t.attrs.href);
    }
    const attrs = t.attrs as Record<string, string | undefined> | undefined;
    if (attrs?.[key] === value) {
      return attrs.content ?? t.children;
    }
  }
  return undefined;
}

describe("site-share", () => {
  it("defines title and description in one place", () => {
    expect(SITE_TITLE).toMatch(/SimBus/);
    expect(SITE_DESCRIPTION.toLowerCase()).toContain("staten island");
    expect(SITE_DESCRIPTION.toLowerCase()).toContain("sim");
    expect(SITE_DESCRIPTION.toLowerCase()).toContain("ferry");
  });

  it("emits canonical, Open Graph, and Twitter head tags", () => {
    const tags = shareMetaTags();
    expect(tagContent(tags, "name", "description")).toBe(SITE_DESCRIPTION);
    expect(tagContent(tags, "property", "og:title")).toBe(SITE_TITLE);
    expect(tagContent(tags, "property", "og:description")).toBe(SITE_DESCRIPTION);
    expect(tagContent(tags, "property", "og:url")).toBe(CANONICAL_URL);
    expect(tagContent(tags, "property", "og:type")).toBe("website");
    expect(tagContent(tags, "property", "og:site_name")).toBe("SimBus");
    expect(tagContent(tags, "property", "og:image")).toBe(OG_IMAGE_URL);
    expect(tagContent(tags, "name", "twitter:card")).toBe("summary_large_image");
    expect(tagContent(tags, "name", "twitter:title")).toBe(SITE_TITLE);
    expect(tagContent(tags, "name", "twitter:description")).toBe(SITE_DESCRIPTION);
    expect(tagContent(tags, "name", "twitter:image")).toBe(OG_IMAGE_URL);
    expect(tagContent(tags, "rel", "canonical")).toBe(CANONICAL_URL);
    expect(tags.find((t) => t.tag === "title")?.children).toBe(SITE_TITLE);
  });
});
import { expect, test } from "@playwright/test";

import {
  CANONICAL_URL,
  OG_IMAGE_PATH,
  OG_IMAGE_URL,
  SITE_DESCRIPTION,
  SITE_TITLE,
} from "../../config/site-share.ts";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

test.describe("share and SEO metadata", () => {
  test("index head includes title, description, canonical, OG, and Twitter tags", async ({
    page,
  }) => {
    await mockNetworkMapApi(page);
    await page.goto("/");

    await expect(page.locator("title")).toHaveText(SITE_TITLE);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      "content",
      SITE_DESCRIPTION,
    );
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", CANONICAL_URL);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", SITE_TITLE);
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute(
      "content",
      SITE_DESCRIPTION,
    );
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", CANONICAL_URL);
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "website");
    await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute(
      "content",
      "Staten Transit",
    );
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", OG_IMAGE_URL);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
      "content",
      "summary_large_image",
    );
    await expect(page.locator('meta[name="twitter:title"]')).toHaveAttribute("content", SITE_TITLE);
    await expect(page.locator('meta[name="twitter:description"]')).toHaveAttribute(
      "content",
      SITE_DESCRIPTION,
    );
    await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute(
      "content",
      OG_IMAGE_URL,
    );
  });

  test("og image is served with an image content-type", async ({ request }) => {
    const res = await request.get(OG_IMAGE_PATH);
    expect(res.ok()).toBe(true);
    expect(res.headers()["content-type"]).toMatch(/^image\//);
  });
});
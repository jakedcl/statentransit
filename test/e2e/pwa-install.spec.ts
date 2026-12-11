import { expect, test } from "@playwright/test";

import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}

test.describe("install to home screen", () => {
  test("links a web manifest and iOS home-screen metadata", async ({ page }) => {
    await mockNetworkMapApi(page);
    await page.goto("/");
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      "href",
      "/manifest.webmanifest",
    );
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
      "href",
      "/apple-touch-icon.png",
    );
    await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute(
      "content",
      "yes",
    );
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#0039A6");
  });

  test("manifest is installable and every icon it names is served as an image", async ({
    request,
  }) => {
    const res = await request.get("/manifest.webmanifest");
    expect(res.ok()).toBe(true);
    const manifest = (await res.json()) as {
      name: string;
      start_url: string;
      display: string;
      icons: ManifestIcon[];
    };
    expect(manifest.name).toBe("Staten Transit");
    expect(manifest.start_url).toBe("/");
    expect(manifest.display).toBe("standalone");
    const purposes = manifest.icons.map((i) => i.purpose ?? "any");
    expect(purposes).toContain("maskable");
    expect(manifest.icons.some((i) => i.sizes === "192x192")).toBe(true);
    expect(manifest.icons.some((i) => i.sizes === "512x512")).toBe(true);

    for (const icon of [...manifest.icons, { src: "/apple-touch-icon.png", type: "image/png" }]) {
      const r = await request.get(icon.src);
      expect(r.ok(), icon.src).toBe(true);
      expect(r.headers()["content-type"], icon.src).toContain(icon.type);
    }
  });
});

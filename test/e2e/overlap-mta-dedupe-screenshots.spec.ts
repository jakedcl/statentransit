import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";
import { waitForMapSettled, waitForNetworkMapLines } from "./helpers/network-map-ready";
import { readE2eMapPadding } from "./helpers/map-viewport-padding";

const ARTIFACT_DIR = "/opt/cursor/artifacts";

/** Downtown Blue (SIM1/2/4/32/34) plus other hues on Richmond Av. */
const RICHMOND_AV = { slug: "richmond-av", lat: 40.59596, lon: -74.08583 };
/** Midtown Orange bundle: SIM8, SIM22, SIM25, SIM26, SIM30. */
const W42ND_SHARED = { slug: "w42nd-shared", lat: 40.75567, lon: -73.98608 };

const CORRIDORS = [RICHMOND_AV, W42ND_SHARED] as const;

test("PR proof: MTA overlap dedupe with Inactive lines pill on", async ({ page }) => {
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  await page.setViewportSize({ width: 1280, height: 800 });

  await mockNetworkMapApi(page);
  await page.route("**/api/health", (r) => r.fulfill({ json: { fixtureMode: false } }));
  await page.route("**/api/vehicles", (r) =>
    r.fulfill({
      json: {
        asOf: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        source: "fixture",
        routes: [],
        vehicles: [],
      },
    }),
  );
  await page.route("**/api/routes/active*", (r) =>
    r.fulfill({ json: { asOf: new Date().toISOString(), windowMinutes: 60, routes: [] } }),
  );

  await page.goto("/map");
  await waitForNetworkMapLines(page);

  await page.getByRole("button", { name: "Map layers" }).click();
  const panel = page.getByRole("group", { name: "Map layers" });
  const pill = panel.getByRole("button", { name: "Inactive lines", exact: true });
  if ((await pill.getAttribute("aria-pressed")) !== "true") await pill.click();
  await expect(pill).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Close layers" }).click();

  const padding = await readE2eMapPadding(page);

  for (const corridor of CORRIDORS) {
    for (const [zoom, tag] of [
      [14, "14"],
      [19, "19"],
    ] as const) {
      await page.evaluate(
        ({ lon, lat, zoom: z, padding: p }) => {
          const host = document.querySelector(".network-map-host") as HTMLElement & {
            __maplibreMap?: import("maplibre-gl").Map;
          };
          const map = host?.__maplibreMap;
          if (!map) return;
          map.setPadding(p);
          map.jumpTo({ center: [lon, lat], zoom: z, duration: 0 });
        },
        { lon: corridor.lon, lat: corridor.lat, zoom, padding },
      );
      await waitForMapSettled(page);
      await page.waitForTimeout(300);
      await page.screenshot({
        path: `${ARTIFACT_DIR}/pr84-${corridor.slug}-inactive-on-z${tag}.png`,
        fullPage: false,
      });
    }
  }
});
import { expect, test, type Page } from "@playwright/test";
import {
  CONTENT_SECURITY_POLICY,
  FRAME_ANCESTORS,
  SECURITY_HEADERS,
} from "../../config/security-headers";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";
import { waitForNetworkMapLines } from "./helpers/network-map-ready";

type CspViolation = {
  directive: string;
  blockedURI: string;
};

async function collectCspViolations(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const violations: CspViolation[] = [];
    (window as Window & { __cspViolations?: CspViolation[] }).__cspViolations =
      violations;
    document.addEventListener("securitypolicyviolation", (event) => {
      violations.push({
        directive: event.effectiveDirective || event.violatedDirective,
        blockedURI: event.blockedURI,
      });
    });
  });
}

async function readCspViolations(page: Page): Promise<CspViolation[]> {
  return page.evaluate(() => {
    return (
      (window as Window & { __cspViolations?: CspViolation[] }).__cspViolations ??
      []
    );
  });
}

async function expectNoCspViolations(page: Page) {
  expect(await readCspViolations(page)).toEqual([]);
}

async function mockStopAndRoute(page: Page) {
  await page.route("**/api/stops/200535", (route) =>
    route.fulfill({
      json: {
        id: "200535",
        code: "200535",
        name: "RICHMOND AV/YUKON AV",
        lat: 40.58,
        lon: -74.16,
        direction: null,
        routes: [{ id: "1", shortName: "SIM4", longName: "", color: null, textColor: null }],
      },
    }),
  );
  await page.route("**/api/stops/200535/monitoring", (route) =>
    route.fulfill({
      json: {
        stopCode: "200535",
        responseTimestamp: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        arrivals: [],
        alerts: [],
      },
    }),
  );
  await page.route("**/api/routes/status*", (route) =>
    route.fulfill({ json: { routes: [] } }),
  );
}

test.describe("CSP", () => {
  test("preview sends enforced frame-ancestors and report-only CSP", async ({
    request,
  }) => {
    for (const path of ["/", "/plan", "/stop/200535", "/ferry/x"]) {
      const response = await request.get(path);
      expect(response.ok(), path).toBeTruthy();
      const headers = response.headers();
      expect(headers["content-security-policy"], path).toBe(FRAME_ANCESTORS);
      expect(headers["content-security-policy-report-only"], path).toBe(
        CONTENT_SECURITY_POLICY,
      );
      expect(headers["x-content-type-options"], path).toBe(
        SECURITY_HEADERS["X-Content-Type-Options"],
      );
      expect(headers["referrer-policy"], path).toBe(
        SECURITY_HEADERS["Referrer-Policy"],
      );
      expect(headers["permissions-policy"], path).toBe(
        SECURITY_HEADERS["Permissions-Policy"],
      );
    }
  });

  test("home, plan, stop, route, and embed load with no CSP violations", async ({
    page,
  }) => {
    await collectCspViolations(page);
    await mockNetworkMapApi(page);
    await mockStopAndRoute(page);

    await page.goto("/");
    await waitForNetworkMapLines(page);
    await expect(page.locator(".network-map-host")).toHaveAttribute(
      "data-basemap",
      /openfreemap|esri/,
      { timeout: 20_000 },
    );
    await expectNoCspViolations(page);

    await page.goto("/plan");
    await expect(page.locator(".network-map-host")).toBeVisible();
    await waitForNetworkMapLines(page);
    await expectNoCspViolations(page);

    await page.goto("/stop/200535");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoCspViolations(page);

    await page.goto("/route/SIM3C");
    await expect(page.locator(".network-map-host")).toBeVisible();
    await waitForNetworkMapLines(page);
    await expectNoCspViolations(page);

    await page.goto("/?embed=1");
    await expect(page.locator(".embed-root")).toBeVisible();
    await waitForNetworkMapLines(page);
    await expectNoCspViolations(page);
  });

  test("backup map loads with OpenFreeMap blocked and no CSP violations", async ({
    page,
  }) => {
    await collectCspViolations(page);
    await mockNetworkMapApi(page);
    await page.route("https://tiles.openfreemap.org/**", (route) => route.abort());

    await page.goto("/");
    await waitForNetworkMapLines(page);
    await expect(page.locator(".network-map-host")).toHaveAttribute(
      "data-basemap",
      "esri",
      { timeout: 20_000 },
    );
    await expectNoCspViolations(page);
  });
});

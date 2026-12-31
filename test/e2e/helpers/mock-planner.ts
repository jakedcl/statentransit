import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { createHash } from "node:crypto";

const FIXTURE = readFileSync("test/fixtures/planner-net.json", "utf8");
const HASH = createHash("sha256").update(FIXTURE).digest("hex").slice(0, 12);
const PATH = `/data/transit-net-${HASH}.json`;

export const PLANNER_FIXTURE_POINTER = {
  path: PATH,
  hash: HASH,
  firstDate: "20270105",
  feeds: { "mta-nyct-sim": { through: "2027-01-06" } },
};

/** Serve the small planner fixture and optional monitoring payloads. */
export async function mockPlanner(
  page: Page,
  opts?: {
    monitoring?: Record<string, unknown>;
    monitoringStatus?: number;
  },
): Promise<void> {
  await page.route("**/data/transit-net.json", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(PLANNER_FIXTURE_POINTER),
    }),
  );
  await page.route(`**/data/transit-net-${HASH}.json`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: FIXTURE,
    }),
  );
  await page.route("**/api/stops/monitoring?*", (route) => {
    if (opts?.monitoringStatus && opts.monitoringStatus >= 400) {
      return route.fulfill({ status: opts.monitoringStatus, json: { error: "down" } });
    }
    return route.fulfill({ json: opts?.monitoring ?? {} });
  });
}

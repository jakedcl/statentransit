import { expect, it } from "vitest";
import { sameRoute } from "../config/route-identity";
import { distinctVehicles, matchesVehicle, vehicleKey } from "../config/arrival-identity";
import { routeLabel, routePillColors } from "../client/lib/route-display";
import { routeDisplayContext, routeLineBaseColor } from "../client/lib/route-line-display";
import { formatInlineLiveMinutes } from "../client/lib/arrival-list-display";
import { arrivalMinute } from "../client/lib/format";
import { shouldSuppressScheduledForRoute } from "../config/schedule-alert-suppress";

it("uses exact route names for alerts and the same color on the map and pill", () => {
  const ref = " MTA NYCT_sim3c ";
  expect(sameRoute(ref, "SIM3C")).toBe(true);
  expect(routeLabel(ref, true)).toBe("3C");
  expect(routeLineBaseColor(ref, routeDisplayContext(new Set(), false)))
    .toBe(routePillColors("SIM3C", "idle-colored").background);
  const alerts = [{ summary: "Detour", affectedLineRefs: ["MTA NYCT_SIM10"] }];
  expect(shouldSuppressScheduledForRoute(alerts, "SIM1")).toBe(false);
  expect(shouldSuppressScheduledForRoute(alerts, "SIM10")).toBe(true);
});

it("keeps the same selection across payloads, including an anonymous bus", () => {
  const map = { route: "SIM3", id: " bus " };
  const row = { routeShortName: "SIM3", vehicleRef: "bus" };
  expect(matchesVehicle(row, vehicleKey(map))).toBe(true);
  expect(distinctVehicles([map, row])).toEqual([map]);
  expect(matchesVehicle({ tripId: "MTA NYCT_123" }, vehicleKey({ tripId: "123" }))).toBe(true);
  expect(matchesVehicle({}, "")).toBe(false);
  expect(distinctVehicles([{}, {}])).toHaveLength(2);
});

it.each([null, -1, 0, 1, 5])("agrees on spoken and visual minutes for %s", (min) => {
  const { ariaLabel, value, hasUnit } = arrivalMinute(min);
  expect(formatInlineLiveMinutes([min])).toEqual({
    ariaLabel, text: hasUnit ? value + " min" : value, hasUnit,
  });
});

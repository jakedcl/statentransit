import { expect, test } from "vitest";
import { dateKey, dayStart, fromInput, toInput } from "../time.ts";

const TZ = "America/New_York";

test("service days start at New York midnight on ordinary dates", () => {
  expect(dayStart("20261230", TZ)).toBe(Date.UTC(2026, 11, 30, 5));
  expect(dayStart("20260704", TZ)).toBe(Date.UTC(2026, 6, 4, 4));
});

test("time picker values survive a round trip", () => {
  expect(toInput(fromInput("2026-12-30T17:05", TZ)!, TZ)).toBe("2026-12-30T17:05");
});

test("time picker round-trips around the spring clock change", () => {
  expect(toInput(fromInput("2027-03-14T01:30", TZ)!, TZ)).toBe("2027-03-14T01:30");
  expect(toInput(fromInput("2027-03-14T03:30", TZ)!, TZ)).toBe("2027-03-14T03:30");
  expect(fromInput("2027-03-14T02:30", TZ)).toBeNull();
});

test("time picker round-trips around the fall clock change", () => {
  expect(toInput(fromInput("2027-11-07T00:30", TZ)!, TZ)).toBe("2027-11-07T00:30");
  expect(toInput(fromInput("2027-11-07T01:30", TZ)!, TZ)).toBe("2027-11-07T01:30");
  expect(toInput(fromInput("2027-11-07T02:30", TZ)!, TZ)).toBe("2027-11-07T02:30");
});

test("fromInput rejects values that are not datetime-local", () => {
  expect(fromInput("tomorrow", TZ)).toBeNull();
  expect(fromInput("", TZ)).toBeNull();
});

test("dateKey is the calendar day in the given zone", () => {
  expect(dateKey(Date.UTC(2026, 11, 30, 4, 30), TZ)).toBe("2026-12-29");
  expect(dateKey(Date.UTC(2026, 11, 30, 5, 0), TZ)).toBe("2026-12-30");
});

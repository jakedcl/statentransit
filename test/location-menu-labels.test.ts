import { describe, expect, it } from "vitest";
import {
  LOCATION_OPTIONS_LABEL,
  LOCATION_USE_MY_LABEL,
} from "../client/shell/location-menu";

describe("location menu labels", () => {
  it("uses plain language for first fix vs the options menu", () => {
    expect(LOCATION_USE_MY_LABEL).toBe("Use my location");
    expect(LOCATION_OPTIONS_LABEL).toBe("Location options");
  });
});
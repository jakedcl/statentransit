import { describe, expect, it } from "vitest";
import { waveDiameterPx } from "../client/lib/nearby-wave";

describe("waveDiameterPx", () => {
  it("matches the ground distance at Staten Island's latitude", () => {
    // 0.75 mi at zoom 14: about 3.63 m per pixel.
    expect(waveDiameterPx(1207, 40.6, 14)).toBeCloseTo(665.4, 0);
  });

  it("doubles with each zoom level", () => {
    expect(waveDiameterPx(1207, 40.6, 15)).toBeCloseTo(2 * waveDiameterPx(1207, 40.6, 14));
  });
});

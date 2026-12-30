import { describe, expect, it, beforeEach } from "vitest";
import {
  cameraMemoryKey,
  cameraPoseClose,
  cameraVisitKey,
  readCameraPose,
  readHomeCameraPose,
  resetCameraMemory,
  saveCameraPose,
  saveHomeCameraPose,
} from "../client/lib/map-camera-memory.ts";
import { projectedPointIsComfortable } from "../client/lib/map-point-visible.ts";

describe("camera memory", () => {
  beforeEach(() => resetCameraMemory());

  it("keys path and search together", () => {
    expect(cameraMemoryKey("/route/SIM3C", "bus=1")).toBe("/route/SIM3C?bus=1");
    expect(cameraMemoryKey("/", "")).toBe("/");
  });

  it("keys camera poses by history visit", () => {
    expect(cameraVisitKey(3)).toBe("visit:3");
    saveCameraPose(cameraVisitKey(3), {
      lng: -74.13,
      lat: 40.61,
      zoom: 15,
      bearing: 0,
      pitch: 0,
    });
    expect(readCameraPose(cameraVisitKey(3))?.zoom).toBe(15);
  });

  it("remembers the last home camera for dismiss-to-home", () => {
    saveHomeCameraPose({ lng: -74.13, lat: 40.61, zoom: 14, bearing: 0, pitch: 0 });
    expect(readHomeCameraPose()?.zoom).toBe(14);
  });

  it("treats tiny camera drift as the same pose", () => {
    const a = { lng: -74.13, lat: 40.61, zoom: 15, bearing: 0, pitch: 0 };
    expect(cameraPoseClose(a, { ...a, lat: 40.610001 })).toBe(true);
    expect(cameraPoseClose(a, { ...a, zoom: 14 })).toBe(false);
  });
});

describe("projectedPointIsComfortable", () => {
  const size = { width: 390, height: 844 };
  const pad = { top: 64, right: 0, bottom: 432, left: 0 };

  it("accepts a point in the visible strip above the sheet", () => {
    expect(projectedPointIsComfortable({ x: 195, y: 220 }, size, pad)).toBe(true);
  });

  it("rejects a point hidden under the sheet", () => {
    expect(projectedPointIsComfortable({ x: 195, y: 500 }, size, pad)).toBe(false);
  });
});

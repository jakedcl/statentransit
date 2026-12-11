import { describe, expect, it } from "vitest";
import { failureFromError, locateDevice, type LocateFailure } from "../client/lib/device-position";

type Call = {
  opts: PositionOptions;
  ok: (pos: GeolocationPosition) => void;
  err: (e: GeolocationPositionError) => void;
};

function fakeGeo() {
  const calls: Call[] = [];
  const geo = {
    getCurrentPosition(ok: PositionCallback, err: PositionErrorCallback, opts: PositionOptions) {
      calls.push({ opts, ok, err: err as Call["err"] });
    },
  } as unknown as Geolocation;
  const quick = () => calls.find((c) => c.opts.enableHighAccuracy === false)!;
  const precise = () => calls.find((c) => c.opts.enableHighAccuracy === true)!;
  return { geo, calls, quick, precise };
}

const pos = (lat: number): GeolocationPosition =>
  ({ coords: { latitude: lat, longitude: -74.1, accuracy: 20 } }) as GeolocationPosition;
const err = (code: number) => ({ code }) as GeolocationPositionError;

function run(geo: Geolocation) {
  const fixes: { lat: number; stage: string }[] = [];
  const fails: LocateFailure[] = [];
  const cancel = locateDevice(
    {
      onFix: (c, stage) => fixes.push({ lat: c.latitude, stage }),
      onFail: (f) => fails.push(f),
    },
    { geolocation: geo },
  );
  return { fixes, fails, cancel };
}

describe("locateDevice", () => {
  it("asks for a quick low-accuracy fix and a precise GPS fix at once", () => {
    const g = fakeGeo();
    run(g.geo);
    expect(g.calls).toHaveLength(2);
    expect(g.quick().opts.timeout).toBeLessThan(g.precise().opts.timeout!);
    expect(g.quick().opts.maximumAge).toBeGreaterThan(g.precise().opts.maximumAge!);
  });

  it("reports the quick fix first and then refines with the precise one", () => {
    const g = fakeGeo();
    const r = run(g.geo);
    g.quick().ok(pos(40.6));
    expect(r.fixes).toEqual([{ lat: 40.6, stage: "quick" }]);
    g.precise().ok(pos(40.61));
    expect(r.fixes).toEqual([
      { lat: 40.6, stage: "quick" },
      { lat: 40.61, stage: "precise" },
    ]);
    expect(r.fails).toEqual([]);
  });

  it("ignores a quick fix that arrives after the precise one", () => {
    const g = fakeGeo();
    const r = run(g.geo);
    g.precise().ok(pos(40.61));
    g.quick().ok(pos(40.6));
    expect(r.fixes).toEqual([{ lat: 40.61, stage: "precise" }]);
  });

  it("a slow GPS that times out is not a failure when the quick fix worked", () => {
    const g = fakeGeo();
    const r = run(g.geo);
    g.quick().ok(pos(40.6));
    g.precise().err(err(3));
    expect(r.fixes).toHaveLength(1);
    expect(r.fails).toEqual([]);
  });

  it("a quick failure is not final while the precise request can still answer", () => {
    const g = fakeGeo();
    const r = run(g.geo);
    g.quick().err(err(2));
    expect(r.fails).toEqual([]);
    g.precise().ok(pos(40.6));
    expect(r.fixes).toEqual([{ lat: 40.6, stage: "precise" }]);
  });

  it("fails as a timeout, not as denied, when both just time out", () => {
    const g = fakeGeo();
    const r = run(g.geo);
    g.quick().err(err(3));
    g.precise().err(err(3));
    expect(r.fails).toEqual(["timeout"]);
  });

  it("fails as unavailable when there is no signal", () => {
    const g = fakeGeo();
    const r = run(g.geo);
    g.quick().err(err(2));
    g.precise().err(err(2));
    expect(r.fails).toEqual(["unavailable"]);
  });

  it("permission denied fails at once, once", () => {
    const g = fakeGeo();
    const r = run(g.geo);
    g.quick().err(err(1));
    g.precise().err(err(1));
    expect(r.fails).toEqual(["denied"]);
  });

  it("reports unsupported without a geolocation API", () => {
    const fails: LocateFailure[] = [];
    locateDevice({ onFix: () => undefined, onFail: (f) => fails.push(f) }, { geolocation: null });
    expect(fails).toEqual(["unsupported"]);
  });

  it("stops reporting after cancel", () => {
    const g = fakeGeo();
    const r = run(g.geo);
    r.cancel();
    g.quick().ok(pos(40.6));
    g.precise().err(err(3));
    expect(r.fixes).toEqual([]);
    expect(r.fails).toEqual([]);
  });

  it("maps error codes", () => {
    expect(failureFromError({ code: 1 })).toBe("denied");
    expect(failureFromError({ code: 3 })).toBe("timeout");
    expect(failureFromError({ code: 2 })).toBe("unavailable");
    expect(failureFromError(null)).toBe("unavailable");
  });
});

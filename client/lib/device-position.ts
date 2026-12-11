/**
 * One way to ask the device where it is, used by every "use my location" button.
 *
 * A single high-accuracy request is slow and fragile: a cold GPS (indoors, just woke up, iOS
 * deciding whether to trust the page) can take longer than any sensible timeout, and it fails
 * outright where a Wi-Fi or cell fix would have answered in a second. So we ask twice at once:
 *
 *  - quick: low accuracy (Wi-Fi / cell), tolerates a cached fix, answers fast;
 *  - precise: GPS, given plenty of time.
 *
 * The first answer is reported straight away; a later precise answer refines it. Only when both
 * fail is it a failure, and the failure says why (permission vs no signal) so callers don't tell
 * someone location is "off" when it merely timed out.
 */

export type LocateStage = "quick" | "precise";
export type LocateFailure = "denied" | "unavailable" | "timeout" | "unsupported";

export type LocateHandlers = {
  onFix: (coords: GeolocationCoordinates, stage: LocateStage) => void;
  onFail: (failure: LocateFailure) => void;
};

export type LocateOptions = {
  /** Oldest cached fix the quick request may return. Default 5 minutes. */
  quickMaxAgeMs?: number;
  /** Injected for tests; defaults to `navigator.geolocation`. */
  geolocation?: Geolocation | null;
};

export const QUICK_TIMEOUT_MS = 8_000;
export const PRECISE_TIMEOUT_MS = 25_000;
export const QUICK_MAX_AGE_MS = 5 * 60_000;
const PRECISE_MAX_AGE_MS = 30_000;

/** PERMISSION_DENIED = 1, POSITION_UNAVAILABLE = 2, TIMEOUT = 3. */
export function failureFromError(err: { code?: number } | null | undefined): LocateFailure {
  if (err?.code === 1) return "denied";
  if (err?.code === 3) return "timeout";
  return "unavailable";
}

/** Starts the locate; returns a function that stops reporting (a newer request replaced it). */
export function locateDevice(handlers: LocateHandlers, options: LocateOptions = {}): () => void {
  const geo =
    options.geolocation !== undefined
      ? options.geolocation
      : typeof navigator !== "undefined"
        ? navigator.geolocation
        : null;
  if (!geo) {
    handlers.onFail("unsupported");
    return () => undefined;
  }

  let cancelled = false;
  let finished = false;
  let gotFix = false;
  let gotPrecise = false;
  let pending = 2;
  const failures: LocateFailure[] = [];

  const settleFailure = () => {
    if (cancelled || finished || gotFix) return;
    finished = true;
    // Denial wins (it will fail again); then a timeout; else no signal.
    const kind = failures.includes("denied")
      ? "denied"
      : failures.includes("timeout")
        ? "timeout"
        : "unavailable";
    handlers.onFail(kind);
  };

  const request = (stage: LocateStage, opts: PositionOptions) => {
    geo.getCurrentPosition(
      (pos) => {
        pending -= 1;
        if (cancelled || finished) return;
        // A quick answer that lands after the precise one adds nothing.
        if (stage === "quick" && gotPrecise) return;
        gotFix = true;
        if (stage === "precise") gotPrecise = true;
        handlers.onFix(pos.coords, stage);
      },
      (err) => {
        pending -= 1;
        if (cancelled || finished) return;
        const failure = failureFromError(err);
        failures.push(failure);
        if (failure === "denied") {
          // No point waiting for the other request.
          settleFailure();
          return;
        }
        if (pending === 0) settleFailure();
      },
      opts,
    );
  };

  request("quick", {
    enableHighAccuracy: false,
    timeout: QUICK_TIMEOUT_MS,
    maximumAge: options.quickMaxAgeMs ?? QUICK_MAX_AGE_MS,
  });
  request("precise", {
    enableHighAccuracy: true,
    timeout: PRECISE_TIMEOUT_MS,
    maximumAge: PRECISE_MAX_AGE_MS,
  });

  return () => {
    cancelled = true;
  };
}

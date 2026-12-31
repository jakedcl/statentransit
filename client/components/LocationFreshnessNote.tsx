import { useEffect, useState } from "preact/hooks";
import { nearbyLocationNoteTitle } from "../lib/nearby-location-note";
import { pickedSpotIsOld, readUserLocation, touchStoredUserLocation } from "../lib/user-location";
import { useScene } from "../shell/scene";

/** Says when the place shown may not be where you are: the device is silent, or the spot is hours old. */
export function LocationFreshnessNote({ onUseMyLocation }: { onUseMyLocation: () => void }) {
  const { gpsState, userLocation, userLocationIsCustom, userLocationAtHub, setScene } = useScene();
  const [oldSpot, setOldSpot] = useState(false);
  const [retrying, setRetrying] = useState(false);

  // Looked at when you open the app or come back to it, not while you are reading the list.
  useEffect(() => {
    const look = () => {
      if (document.visibilityState === "visible") setOldSpot(pickedSpotIsOld(readUserLocation()));
    };
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [userLocation]);

  useEffect(() => {
    if (gpsState !== "checking") setRetrying(false);
  }, [gpsState]);

  if (userLocationIsCustom) {
    if (!oldSpot) return null;
    return (
      <div class="hub-note" data-testid="old-spot-note" role="status">
        <p class="hub-note__text">Still showing {nearbyLocationNoteTitle(userLocationAtHub)}.</p>
        <div class="hub-note__actions">
          <button type="button" class="hub-note__action" onClick={onUseMyLocation}>
            Use my location
          </button>
          <button
            type="button"
            class="hub-note__action hub-note__action--secondary"
            onClick={() => {
              touchStoredUserLocation();
              setOldSpot(false);
            }}
          >
            Keep this spot
          </button>
        </div>
      </div>
    );
  }

  if (!userLocation || !(gpsState === "lost" || gpsState === "denied" || retrying)) return null;
  return (
    <div class="hub-note" data-testid="location-lost-note" role="status">
      <p class="hub-note__text">
        <strong class="hub-note__headline">
          {gpsState === "denied" ? "Location is off for this site." : "Can’t find you right now."}
        </strong>
        <span class="hub-note__sub">Showing where you last were.</span>
      </p>
      <div class="hub-note__actions">
        <button
          type="button"
          class="hub-note__action"
          disabled={retrying}
          onClick={() => {
            setRetrying(true);
            setScene({ gpsState: "checking" });
          }}
        >
          {retrying ? "Locating…" : "Try again"}
        </button>
        <button
          type="button"
          class="hub-note__action hub-note__action--secondary"
          onClick={() => setScene({ locateCustomPickerOpen: true })}
        >
          Pick a spot
        </button>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { isInNycServiceArea } from "@config/nyc-area";
import { Button } from "../components/ui/Button";
import { IconButton } from "../components/ui/IconButton";
import { LocateButton } from "../components/ui/LocateButton";
import { IconSearch } from "../components/ui/Icons";
import { IconClose } from "./shell-icons";
import { SearchField } from "../components/ui/SearchField";
import { useLocationPickerSuggestions } from "../lib/location-picker-suggestions";
import { suggestionDisplayLabel } from "../lib/plan-labels";
import type { TripPlannerSuggestion } from "../lib/trip-suggestions";
import {
  clearStoredUserLocation,
  saveCustomUserLocation,
  saveGpsUserLocation,
} from "../lib/user-location";
import { useScene } from "./scene";

const PICK_SUGGESTIONS_ID = "locate-pick-suggestions";

export function LocateDock() {
  const { setScene, userLocation, userLocationIsCustom, locationPick } = useScene();
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [pickQuery, setPickQuery] = useState("");
  const [pickLabel, setPickLabel] = useState("");
  const menuRef = useRef<HTMLDivElement>(null);
  const hasStoredLocation = userLocation !== null;

  const pickSuggestions = useLocationPickerSuggestions(pickQuery, customOpen);
  const pickPoint = locationPick ?? userLocation;

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (menuRef.current?.contains(target)) return;
      setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [menuOpen]);

  const applyGps = useCallback(
    (latitude: number, longitude: number) => {
      saveGpsUserLocation(latitude, longitude);
      setScene({
        userLocation: { lat: latitude, lon: longitude },
        userLocationIsCustom: false,
        locationPick: null,
        focus: { lat: latitude, lon: longitude, zoom: 14 },
      });
      setMessage(null);
    },
    [setScene],
  );

  const requestGps = useCallback(() => {
    if (!navigator.geolocation) {
      setMessage("Location isn’t available in this browser.");
      return;
    }
    setLocating(true);
    setMessage("Finding you…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        const { latitude, longitude } = coords;
        if (!isInNycServiceArea(latitude, longitude)) {
          setMessage("You’re outside the NYC area.");
          return;
        }
        applyGps(latitude, longitude);
      },
      () => {
        setLocating(false);
        setScene({ userLocation: null, userLocationIsCustom: false });
        clearStoredUserLocation();
        setMessage("Turn on location to center the map.");
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  }, [applyGps, setScene]);

  const onLocateClick = useCallback(() => {
    if (!hasStoredLocation) {
      requestGps();
      return;
    }
    setMenuOpen((open) => !open);
  }, [hasStoredLocation, requestGps]);

  const openCustomPicker = () => {
    setMenuOpen(false);
    const seed = userLocation ?? { lat: 40.579, lon: -74.15 };
    setScene({ locationPick: seed, focus: { ...seed, zoom: 14 } });
    setPickQuery("");
    setPickLabel("");
    setCustomOpen(true);
  };

  const closeCustomPicker = () => {
    setCustomOpen(false);
    setScene({ locationPick: null });
    setPickQuery("");
    setPickLabel("");
  };

  const movePick = (lat: number, lon: number, label?: string) => {
    if (label) setPickLabel(label);
    setScene({
      locationPick: { lat, lon },
      focus: { lat, lon, zoom: 15 },
    });
  };

  const applyPickSuggestion = (item: TripPlannerSuggestion) => {
    const label = suggestionDisplayLabel(item);
    setPickQuery(label);
    setPickLabel(label);
    movePick(item.lat, item.lon, label);
  };

  const confirmCustom = () => {
    if (!pickPoint || !isInNycServiceArea(pickPoint.lat, pickPoint.lon)) {
      setMessage("Pick a spot in the NYC area.");
      return;
    }
    saveCustomUserLocation(pickPoint.lat, pickPoint.lon, pickLabel || pickQuery);
    setScene({
      userLocation: { lat: pickPoint.lat, lon: pickPoint.lon },
      userLocationIsCustom: true,
      locationPick: null,
      focus: { lat: pickPoint.lat, lon: pickPoint.lon, zoom: 14 },
    });
    setCustomOpen(false);
    setMessage(null);
  };

  const resetToGps = () => {
    setMenuOpen(false);
    requestGps();
  };

  return (
    <div class="locate-dock" ref={menuRef}>
      {userLocationIsCustom ? (
        <p class="locate-dock__custom" role="status">
          Custom location
        </p>
      ) : null}
      {message ? (
        <p class="locate-dock__status" role="status">
          {message}
        </p>
      ) : null}
      {customOpen ? (
        <div class="locate-custom" role="dialog" aria-label="Set custom location">
          <div class="locate-custom__head">
            <h2 class="locate-custom__title">Custom location</h2>
            <IconButton label="Close" onClick={closeCustomPicker}>
              <IconClose />
            </IconButton>
          </div>
          <SearchField
            id="locate-pick-search"
            value={pickQuery}
            placeholder="Address or bus stop"
            icon={<IconSearch />}
            listbox={{
              id: PICK_SUGGESTIONS_ID,
              expanded: pickSuggestions.length > 0,
            }}
            onInput={setPickQuery}
          />
          <ul
            id={PICK_SUGGESTIONS_ID}
            class="locate-custom__suggestions"
            role="listbox"
            aria-label="Location suggestions"
            hidden={!pickSuggestions.length}
          >
            {pickSuggestions.map((item, index) => (
              <li
                key={
                  item.kind === "stop"
                    ? `stop-${item.stopId}`
                    : `addr-${item.lat}-${item.lon}-${index}`
                }
                class="locate-custom__suggestion"
                role="option"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyPickSuggestion(item)}
              >
                {suggestionDisplayLabel(item)}
              </li>
            ))}
          </ul>
          <p class="locate-custom__hint">Drag the pin on the map, then confirm.</p>
          <div class="locate-custom__actions">
            <Button variant="secondary" onClick={closeCustomPicker}>
              Cancel
            </Button>
            <Button onClick={confirmCustom}>Use this spot</Button>
          </div>
        </div>
      ) : null}
      {menuOpen ? (
        <div class="locate-menu" role="menu">
          <button type="button" class="locate-menu__item" role="menuitem" onClick={resetToGps}>
            Reset to my location
          </button>
          <button
            type="button"
            class="locate-menu__item"
            role="menuitem"
            onClick={openCustomPicker}
          >
            Set custom location
          </button>
        </div>
      ) : null}
      <span class="locate-dock__btn">
        <LocateButton
          label="Center map on your location"
          locating={locating}
          onClick={onLocateClick}
        />
      </span>
    </div>
  );
}
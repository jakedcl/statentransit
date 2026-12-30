import { createPortal } from "preact/compat";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { isInSimServiceArea } from "@config/sim-service-area";
import { Button } from "../components/ui/Button";
import { IconButton } from "../components/ui/IconButton";
import { LocateButton } from "../components/ui/LocateButton";
import { IconSearch } from "../components/ui/Icons";
import { IconClose } from "./shell-icons";
import { SearchField } from "../components/ui/SearchField";
import { useLocationPickerSuggestions } from "../lib/location-picker-suggestions";
import { suggestionDetail, suggestionDisplayLabel } from "../lib/plan-labels";
import type { TripPlannerSuggestion } from "../lib/trip-suggestions";
import { applyDeviceGpsFix, deviceGpsFromCoords } from "../lib/device-gps";
import { locateDevice } from "../lib/device-position";
import { clearStoredUserLocation, saveCustomUserLocation } from "../lib/user-location";
import {
  applyDowntownHubLocation,
  DOWNTOWN_HUB,
  DOWNTOWN_HUB_LABEL,
} from "../lib/downtown-hub";
import { applyOutOfAreaGpsFallback } from "../lib/service-area-fallback";
import { useScene } from "./scene";
import { useSheetCollapsedWhile } from "./BottomSheet";
import { MAP_FILTER_BAR_ID } from "./MapFilterBar";

const PICK_SUGGESTIONS_ID = "locate-pick-suggestions";
export const LOCATION_MENU_ID = "location-menu";

export const LOCATION_USE_MY_LABEL = "Use my location";
export const LOCATION_OPTIONS_LABEL = "Location options";

function useOverlayPortalHost() {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setHost(document.body);
  }, []);
  return host;
}

type MenuAnchorMode = "default" | "chrome-desktop" | "chrome-mobile";

function anchorMenuStyle(
  anchor: HTMLElement,
  preferAbove: boolean,
  mode: MenuAnchorMode = "default",
  menuRoot: HTMLElement | null = null,
) {
  const rect = anchor.getBoundingClientRect();
  const gap = 4;
  if (mode === "chrome-desktop") {
    // Drop to the right of the button so the wide menu sits over the map, not the sidebar copy.
    return `top:${rect.top}px;left:${rect.right + gap}px;right:auto;transform:none`;
  }
  if (mode === "chrome-mobile") {
    const right = window.innerWidth - rect.right;
    const menuEl = menuRoot?.querySelector("#location-menu") as HTMLElement | null;
    const measured =
      menuEl?.getBoundingClientRect().height ?? menuEl?.offsetHeight ?? menuRoot?.offsetHeight ?? 0;
    const menuHeight = measured > 0 ? measured : 190;
    const status = document.querySelector(".shell-map__status");
    const filterBar = document.getElementById(MAP_FILTER_BAR_ID);
    const filterTop = filterBar?.getBoundingClientRect().top ?? Infinity;
    const statusTop = status
      ? status.getBoundingClientRect().top - gap
      : Infinity;
    const maxBottom = Math.min(rect.top - gap, statusTop, filterTop - gap);
    const insetTop = 8;
    let menuTop = maxBottom - menuHeight;
    if (menuTop < insetTop) menuTop = insetTop;
    if (menuTop + menuHeight > maxBottom) {
      menuTop = Math.max(insetTop, maxBottom - menuHeight);
    }
    return `top:${menuTop}px;right:${right}px;left:auto;transform:none`;
  }
  const right = window.innerWidth - rect.right;
  const estMenuPx = 190;
  const openAbove = preferAbove && rect.top >= estMenuPx + 8;
  if (openAbove) {
    return `top:${rect.top}px;right:${right}px;transform:translateY(calc(-100% - ${gap}px))`;
  }
  return `top:${rect.bottom + gap}px;right:${right}px`;
}

/** Escape sheet overflow on mobile; anchor to the locate button. */
function ChromeMenuPortal({
  children,
  anchorRef,
  portalRef,
}: {
  children: ComponentChildren;
  anchorRef: { current: HTMLElement | null };
  portalRef: { current: HTMLDivElement | null };
}) {
  const host = useOverlayPortalHost();
  const [style, setStyle] = useState<string | null>(null);

  const sync = useCallback(() => {
    const place = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const desktop = window.matchMedia("(min-width: 1024px)").matches;
      if (desktop) {
        setStyle(anchorMenuStyle(anchor, true, "chrome-desktop"));
        return;
      }
      setStyle(anchorMenuStyle(anchor, true, "chrome-mobile", portalRef.current));
    };
    place();
    requestAnimationFrame(place);
  }, [anchorRef, portalRef]);

  useLayoutEffect(() => {
    const shell = document.querySelector(".shell");
    let observedStatus: Element | null = null;
    let observedFilter: Element | null = null;
    let ro: ResizeObserver | null = null;

    const ensureStatusObserved = () => {
      if (!ro) return;
      const status = document.querySelector(".shell-map__status");
      if (status === observedStatus) return;
      if (observedStatus) ro.unobserve(observedStatus);
      observedStatus = status;
      if (status) ro.observe(status);
      const filter = document.getElementById(MAP_FILTER_BAR_ID);
      if (filter === observedFilter) return;
      if (observedFilter) ro.unobserve(observedFilter);
      observedFilter = filter;
      if (filter) ro.observe(filter);
    };

    const relayout = () => {
      ensureStatusObserved();
      sync();
    };

    ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(relayout) : null;
    relayout();
    const sheet = document.querySelector(".sheet");
    if (sheet && ro) ro.observe(sheet);
    const anchor = anchorRef.current;
    if (anchor && ro) ro.observe(anchor);
    const portal = portalRef.current;
    if (portal && ro) ro.observe(portal);
    ensureStatusObserved();

    const mo =
      typeof MutationObserver !== "undefined"
        ? new MutationObserver(() => {
            relayout();
          })
        : null;
    if (shell && mo) {
      mo.observe(shell, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }

    window.addEventListener("resize", relayout);
    window.addEventListener("scroll", relayout, true);
    return () => {
      mo?.disconnect();
      ro?.disconnect();
      window.removeEventListener("resize", relayout);
      window.removeEventListener("scroll", relayout, true);
    };
  }, [sync, children, anchorRef, portalRef]);

  if (!host || !style) return null;
  return createPortal(
    <div
      class="locate-dock__float locate-dock__float--anchored"
      ref={portalRef}
      style={style}
    >
      {children}
    </div>,
    host,
  );
}

function ChromeCustomPortal({
  children,
  anchorRef,
}: {
  children: ComponentChildren;
  anchorRef: { current: HTMLElement | null };
}) {
  const host = useOverlayPortalHost();
  const [style, setStyle] = useState<string | null>(null);

  const sync = useCallback(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    const mobile = window.matchMedia("(max-width: 1023px)").matches;
    if (mobile) {
      setStyle("");
      return;
    }
    const desktop = window.matchMedia("(min-width: 1024px)").matches;
    setStyle(anchorMenuStyle(anchor, false, desktop ? "chrome-desktop" : "default"));
  }, [anchorRef]);

  useLayoutEffect(() => {
    sync();
    window.addEventListener("resize", sync);
    window.addEventListener("scroll", sync, true);
    return () => {
      window.removeEventListener("resize", sync);
      window.removeEventListener("scroll", sync, true);
    };
  }, [sync, children]);

  if (!host) return null;
  const mobile = typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches;
  if (mobile) {
    return createPortal(
      <div class="locate-dock__float locate-dock__float--pick-mobile">{children}</div>,
      host,
    );
  }
  if (!style) return null;
  return createPortal(
    <div class="locate-dock__float locate-dock__float--anchored" style={style}>
      {children}
    </div>,
    host,
  );
}

/** Map overlay column or home sheet chrome — same menu and behavior. */
export function LocationMenuControl({
  placement,
}: {
  placement: "map" | "chrome";
}) {
  const {
    setScene,
    userLocation,
    userLocationAtHub,
    locationPick,
    locateCustomPickerOpen,
    locateMenuOpenRequest,
  } = useScene();
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [pickQuery, setPickQuery] = useState("");
  const [pickLabel, setPickLabel] = useState<{ text: string; lat: number; lon: number } | null>(
    null,
  );
  const menuRef = useRef<HTMLDivElement>(null);
  const menuPortalRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLSpanElement>(null);

  const pickSuggestions = useLocationPickerSuggestions(pickQuery, customOpen);
  const pickPoint = locationPick ?? userLocation;
  useSheetCollapsedWhile(customOpen);

  useLayoutEffect(() => {
    if (!customOpen) return;
    const bump = () => window.dispatchEvent(new Event("statentransit:pick-chrome-resize"));
    bump();
    const id = window.requestAnimationFrame(bump);
    return () => window.cancelAnimationFrame(id);
  }, [customOpen, pickQuery, pickSuggestions.length]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (menuRef.current?.contains(target)) return;
      if (menuPortalRef.current?.contains(target)) return;
      setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [menuOpen]);

  const stopLocateRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopLocateRef.current?.(), []);

  const requestGps = useCallback(() => {
    stopLocateRef.current?.();
    setLocating(true);
    setMessage("Finding you…");
    let centered = false;
    stopLocateRef.current = locateDevice({
      onFix: (coords) => {
        const fix = deviceGpsFromCoords(coords);
        if (!fix) {
          applyOutOfAreaGpsFallback(setScene);
          setLocating(false);
          setMessage(null);
          return;
        }
        applyDeviceGpsFix(setScene, fix, {
          updateUserLocation: true,
          ...(centered ? {} : { focus: { lat: fix.lat, lon: fix.lon, zoom: 14 } }),
        });
        centered = true;
        setLocating(false);
        setMessage(null);
      },
      onFail: (failure) => {
        setLocating(false);
        if (failure === "denied" || failure === "unsupported") {
          setScene({ userLocation: null, userLocationIsCustom: false, userLocationAtHub: false });
          clearStoredUserLocation();
          setMessage(
            failure === "denied"
              ? "Turn on location to center the map."
              : "Location isn’t available in this browser.",
          );
          return;
        }
        setMessage("Couldn’t find you yet. Check your signal and try again.");
      },
    });
  }, [setScene]);

  const onLocateClick = useCallback(() => {
    setMenuOpen((open) => !open);
  }, []);

  const openCustomPicker = useCallback(() => {
    setMenuOpen(false);
    const seed = userLocation ?? { lat: 40.579, lon: -74.15 };
    setScene({ locationPick: seed, focus: { ...seed, zoom: 14 } });
    setPickQuery("");
    setPickLabel(null);
    setCustomOpen(true);
  }, [setScene, userLocation]);

  useEffect(() => {
    if (!locateCustomPickerOpen) return;
    openCustomPicker();
    setScene({ locateCustomPickerOpen: false });
  }, [locateCustomPickerOpen, openCustomPicker, setScene]);

  useEffect(() => {
    if (!locateMenuOpenRequest) return;
    setMenuOpen(true);
    setScene({ locateMenuOpenRequest: false });
  }, [locateMenuOpenRequest, setScene]);

  const closeCustomPicker = () => {
    setCustomOpen(false);
    setScene({ locationPick: null });
    setPickQuery("");
    setPickLabel(null);
  };

  const movePick = (lat: number, lon: number, label?: string) => {
    if (label) setPickLabel({ text: label, lat, lon });
    setScene({
      locationPick: { lat, lon },
      focus: { lat, lon, zoom: 15 },
    });
  };

  const applyPickSuggestion = (item: TripPlannerSuggestion) => {
    const label = suggestionDisplayLabel(item);
    setPickQuery(label);
    movePick(item.lat, item.lon, label);
  };

  const confirmCustom = () => {
    if (!pickPoint || !isInSimServiceArea(pickPoint.lat, pickPoint.lon)) {
      setMessage("Pick a spot in the NYC area.");
      return;
    }
    const labelStillFits =
      pickLabel !== null && pickLabel.lat === pickPoint.lat && pickLabel.lon === pickPoint.lon;
    saveCustomUserLocation(
      pickPoint.lat,
      pickPoint.lon,
      labelStillFits ? pickLabel.text : undefined,
      { outsideServiceArea: false },
    );
    setScene({
      userLocation: { lat: pickPoint.lat, lon: pickPoint.lon },
      userLocationIsCustom: true,
      gpsOutsideServiceArea: false,
      userLocationAtHub: false,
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

  const goToHub = () => {
    setMenuOpen(false);
    applyDowntownHubLocation(setScene);
    setMessage(null);
  };

  const customPicker = customOpen ? (
    <div class="locate-custom" role="dialog" aria-label="Pick another spot">
      <div class="locate-custom__head">
        <h2 class="locate-custom__title">Pick another spot</h2>
        <IconButton label="Close" onClick={closeCustomPicker}>
          <IconClose />
        </IconButton>
      </div>
      <SearchField
        id="locate-pick-search"
        value={pickQuery}
        placeholder="Address, place or stop"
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
            {suggestionDetail(item) ? (
              <span class="plan-suggestion__detail">{suggestionDetail(item)}</span>
            ) : null}
          </li>
        ))}
      </ul>
      <p class="locate-custom__hint">Tap the map or drag the pin, then confirm.</p>
      <div class="locate-custom__actions">
        <Button variant="secondary" onClick={closeCustomPicker}>
          Cancel
        </Button>
        <Button onClick={confirmCustom}>Use this spot</Button>
      </div>
    </div>
  ) : null;

  const menuBlock = menuOpen ? (
    <div id={LOCATION_MENU_ID} class="locate-menu" role="menu">
      <button type="button" class="locate-menu__item" role="menuitem" onClick={resetToGps}>
        {LOCATION_USE_MY_LABEL}
      </button>
      <button
        type="button"
        class="locate-menu__item locate-menu__item--hub"
        role="menuitem"
        aria-current={userLocationAtHub ? "true" : undefined}
        onClick={goToHub}
      >
        {DOWNTOWN_HUB_LABEL}
        <span class="locate-menu__sub">{DOWNTOWN_HUB.routes.length} lines to Staten Island</span>
      </button>
      <button type="button" class="locate-menu__item" role="menuitem" onClick={openCustomPicker}>
        Pick another spot
      </button>
    </div>
  ) : null;

  const chromeMenuBody = (
    <>
      {message ? (
        <p class="where-to-locate-msg" role="status">
          {message}
        </p>
      ) : null}
      {menuBlock}
    </>
  );

  const chromeMenuPortaled =
    placement === "chrome" && (message || menuOpen) ? (
      <ChromeMenuPortal anchorRef={anchorRef} portalRef={menuPortalRef}>
        {chromeMenuBody}
      </ChromeMenuPortal>
    ) : null;

  const inlineMapFloat =
    placement === "map" && (message || menuOpen || (customOpen && placement === "map"));

  const dockPopovers = inlineMapFloat ? (
    <div class="locate-dock__float">
      {message ? (
        <p class="locate-dock__status" role="status">
          {message}
        </p>
      ) : null}
      {customPicker}
      {menuBlock}
    </div>
  ) : null;

  const chromeCustomFloated =
    placement === "chrome" && customOpen ? (
      <ChromeCustomPortal anchorRef={anchorRef}>{customPicker}</ChromeCustomPortal>
    ) : null;

  return (
    <div
      class={`locate-dock locate-dock--${placement}`}
      data-locate-dock
      data-testid={placement === "chrome" ? "home-location-control" : undefined}
      ref={menuRef}
    >
      <span class="locate-dock__btn" ref={anchorRef}>
        <LocateButton
          surface="map"
          label={LOCATION_OPTIONS_LABEL}
          locating={locating}
          menu
          expanded={menuOpen}
          controls={LOCATION_MENU_ID}
          onClick={onLocateClick}
        />
      </span>
      {dockPopovers}
      {chromeMenuPortaled}
      {chromeCustomFloated}
    </div>
  );
}
import { createPortal } from "preact/compat";
import { useContext, useCallback, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { isInSimServiceArea } from "@config/sim-service-area";
import { Button } from "../components/ui/Button";
import { IconButton } from "../components/ui/IconButton";
import { LocateButton } from "../components/ui/LocateButton";
import { SchedulePicker } from "./SchedulePicker";
import { ScheduleClock } from "../lib/schedule-clock";
import { IconCheck, IconClock, IconLocate, IconPin, IconSkyline, IconSearch } from "../components/ui/Icons";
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
import { useSheet, useSheetCollapsedWhile } from "./BottomSheet";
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

/** Fallback if the header slot is not mounted yet. Keep the choices above map controls. */
function mobileMenuStyle(anchor: HTMLElement, menu: HTMLElement | null) {
  const rect = anchor.getBoundingClientRect();
  const width = menu?.offsetWidth ?? 260;
  const right = Math.min(window.innerWidth - rect.right, Math.max(8, window.innerWidth - width - 8));
  const filter = document.getElementById(MAP_FILTER_BAR_ID);
  const status = document.querySelector(".shell-map__status");
  const bottom = Math.min(
    rect.top,
    status?.getBoundingClientRect().top ?? Infinity,
    filter?.getBoundingClientRect().top ?? Infinity,
  ) - 6;
  const top = Math.max(8, bottom - (menu?.offsetHeight ?? 190));
  return `top:${top}px;right:${right}px`;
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
    const anchor = anchorRef.current;
    if (anchor && portalRef.current) setStyle(mobileMenuStyle(anchor, portalRef.current));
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
  }, [sync, host, anchorRef, portalRef]);

  if (!host) return null;
  return createPortal(
    <div
      class="locate-dock__float locate-dock__float--anchored"
      ref={portalRef}
      style={style ?? "visibility:hidden"}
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
    const rect = anchor.getBoundingClientRect();
    setStyle(`top:${rect.bottom + 8}px;right:${window.innerWidth - rect.right}px`);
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
  dropdown,
  setAt,
}: {
  dropdown?: { current: HTMLDivElement | null };
  setAt?: (at?: Date) => void;
  placement: "map" | "chrome";
}) {
  const {
    setScene,
    userLocation,
    userLocationIsCustom,
    userLocationAtHub,
    locationPick,
    locateCustomPickerOpen,
    locateMenuOpenRequest,
  } = useScene();
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const at = useContext(ScheduleClock);
  const [panel, setPanel] = useState<"location" | "clock" | null>(null);
  // Keep the outgoing panel mounted while the header folds back up.
  const [closing, setClosing] = useState<typeof panel>(null);
  useLayoutEffect(() => {
    if (!dropdown || message || panel) {
      setClosing(dropdown && !message ? panel : null);
      return;
    }
    // A quick second tap or reduced motion can skip the transition entirely.
    const slide = dropdown.current?.firstElementChild;
    if (!slide?.getAnimations().length) setClosing(null);
  }, [panel, dropdown, message]);
  const menuOpen = panel === "location";
  const clockOpen = panel === "clock";
  const clockRef = useRef<HTMLButtonElement>(null);
  const { desktop, snap, setSnap } = useSheet();
  const restoreSnap = useRef<typeof snap | null>(null);
  // The clock form can clip on a short half sheet. Leave location picking alone:
  // that flow already drops the sheet to peek and restores the snap it started from.
  useLayoutEffect(() => {
    if (placement !== "chrome" || desktop) return;
    if (panel !== "clock") {
      if (restoreSnap.current) {
        const back = restoreSnap.current;
        restoreSnap.current = null;
        setSnap(back);
      }
      return;
    }
    const sheet = document.querySelector(".sheet");
    const open = document.getElementById("schedule-picker");
    if (!sheet || !open) return;
    if (open.getBoundingClientRect().bottom > sheet.getBoundingClientRect().bottom - 4) {
      if (restoreSnap.current === null) restoreSnap.current = snap;
      setSnap("full");
    }
  }, [panel, closing, placement, desktop, snap, setSnap]);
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
  const takePickRestoreSnap = useSheetCollapsedWhile(customOpen);
  // The menu raised the sheet from peek, so it goes back there when the menu closes.
  const raisedFromPeek = useRef(false);
  useEffect(() => {
    if (panel || !raisedFromPeek.current) return;
    raisedFromPeek.current = false;
    if (snap === "half") setSnap("peek");
  }, [panel, snap, setSnap]);

  useLayoutEffect(() => {
    if (!customOpen) return;
    const bump = () => window.dispatchEvent(new Event("statentransit:pick-chrome-resize"));
    bump();
    const id = window.requestAnimationFrame(bump);
    return () => window.cancelAnimationFrame(id);
  }, [customOpen, pickQuery, pickSuggestions.length]);

  useLayoutEffect(() => {
    if (!panel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setPanel(null);
      (panel === "clock" ? clockRef.current : anchorRef.current?.querySelector("button"))?.focus();
    };
    const onOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (menuRef.current?.contains(target)) return;
      if (menuPortalRef.current?.contains(target)) return;
      setPanel(null);
    };
    document.addEventListener("click", onOutsideClick, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onOutsideClick, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [panel]);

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

  const openCustomPicker = useCallback(() => {
    setPanel(null);
    if (raisedFromPeek.current) {
      raisedFromPeek.current = false;
      setSnap("peek");
    }
    const seed = userLocation ?? { lat: 40.579, lon: -74.15 };
    setScene({ locationPick: seed, focus: { ...seed, zoom: 14 } });
    setPickQuery("");
    setPickLabel(null);
    setCustomOpen(true);
  }, [setScene, setSnap, userLocation]);

  useEffect(() => {
    if (!locateCustomPickerOpen) return;
    openCustomPicker();
    setScene({ locateCustomPickerOpen: false });
  }, [locateCustomPickerOpen, openCustomPicker, setScene]);

  useEffect(() => {
    if (!locateMenuOpenRequest) return;
    setPanel("location");
    setScene({ locateMenuOpenRequest: false });
  }, [locateMenuOpenRequest, setScene]);

  const closeCustomPicker = () => {
    setCustomOpen(false);
    setScene({ locationPick: null });
    setPickQuery("");
    setPickLabel(null);
  };

  const togglePanel = (next: "location" | "clock") => {
    if (panel === next) {
      setPanel(null);
      return;
    }
    // The panel folds out under the search row. With the sheet at peek that is below the
    // screen, and the button looks dead. (The clock raises the sheet itself.)
    if (placement === "chrome" && !desktop && snap === "peek") {
      const before = customOpen ? (takePickRestoreSnap() ?? "peek") : "peek";
      if (customOpen || next === "location") {
        raisedFromPeek.current = before === "peek";
        setSnap(before === "peek" ? "half" : before);
      }
    }
    if (customOpen) closeCustomPicker();
    setPanel(next);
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
    setPanel(null);
    requestGps();
  };

  const goToHub = () => {
    closeCustomPicker();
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
      {pickQuery.trim() ? null : (
        <button type="button" class="locate-menu__item locate-custom__suggested"
          aria-current={userLocationAtHub ? "true" : undefined} onClick={goToHub}>
          <span class="locate-menu__icon"><IconSkyline /></span>
          <span>
            {DOWNTOWN_HUB_LABEL}
            <span class="locate-menu__sub">{DOWNTOWN_HUB.routes.length} lines to Staten Island</span>
          </span>
          {userLocationAtHub && <IconCheck />}
        </button>
      )}
      <p class="locate-custom__hint">Tap the map or drag the blue dot, then confirm.</p>
      <div class="locate-custom__actions">
        <Button variant="secondary" onClick={closeCustomPicker}>
          Cancel
        </Button>
        <Button onClick={confirmCustom}>Use this spot</Button>
      </div>
    </div>
  ) : null;

  const choices = [
    { label: LOCATION_USE_MY_LABEL, icon: IconLocate, action: resetToGps,
      selected: userLocation && !userLocationIsCustom && !userLocationAtHub },
    { label: "Pick another spot", icon: IconPin, action: openCustomPicker,
      selected: userLocationIsCustom || userLocationAtHub,
      detail: userLocationAtHub ? DOWNTOWN_HUB_LABEL : undefined },
  ];
  const visiblePanel = panel ?? (message ? null : closing);
  const menuBlock = visiblePanel === "location" ? (
    <div id={LOCATION_MENU_ID} class="locate-menu" role="menu" aria-label="Location options">
      {choices.map(({ label, icon: Icon, selected, action, detail }) => (
        <button key={label} type="button" class="locate-menu__item" role="menuitem"
          aria-current={selected ? "true" : undefined} onClick={action}>
          <span class="locate-menu__icon"><Icon /></span>
          <span>{label}{detail && <span class="locate-menu__sub">{detail}</span>}</span>
          {selected && <IconCheck />}
        </button>
      ))}
    </div>
  ) : null;

  const chromeMenuBody = (
    <>
      {message && !panel ? (
        <p class="where-to-locate-msg" role="status">
          {message}
        </p>
      ) : null}
      {menuBlock}
      {visiblePanel === "clock" && setAt && (
        <SchedulePicker close={() => { setPanel(null); clockRef.current?.focus(); }}
          onChange={(value) => { setPanel(null); setAt(value); }} />
      )}
    </>
  );

  const chromeMenuPortaled =
    placement !== "chrome" || (!message && !panel && !closing) ? null : dropdown?.current ? (
      createPortal(
        <div
          class="where-to-dropdown__slide"
          inert={!panel && !message}
          onTransitionEnd={(event) => {
            if (event.propertyName === "grid-template-rows" && !panel) setClosing(null);
          }}
        >
          <div class="where-to-dropdown__content" ref={menuPortalRef}>
            {chromeMenuBody}
          </div>
        </div>,
        dropdown.current,
      )
    ) : (
      <ChromeMenuPortal anchorRef={anchorRef} portalRef={menuPortalRef}>
        {chromeMenuBody}
      </ChromeMenuPortal>
    );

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
      ref={menuRef}
    >
      {setAt && (
        <button type="button" ref={clockRef}
          class={`map-controls__btn${(at && !menuOpen) || clockOpen ? " map-controls__btn--active" : ""}`}
          aria-label="Choose date and time" title="Choose date and time"
          aria-haspopup="dialog" aria-expanded={clockOpen} aria-controls="schedule-picker"
          onClick={() => togglePanel("clock")}>
          <IconClock />
        </button>
      )}
      <span class="locate-dock__btn" ref={anchorRef}
        data-testid={placement === "chrome" ? "home-location-control" : undefined}>
        <LocateButton
          surface="map"
          label={LOCATION_OPTIONS_LABEL}
          locating={locating}
          menu
          expanded={menuOpen}
          controls={LOCATION_MENU_ID}
          onClick={() => togglePanel("location")}
        />
      </span>
      {dockPopovers}
      {chromeMenuPortaled}
      {chromeCustomFloated}
    </div>
  );
}
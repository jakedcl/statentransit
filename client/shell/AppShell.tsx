import type { ComponentChildren } from "preact";
import { lazy, Suspense } from "preact/compat";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { Link, useLocation, useSearch } from "wouter";
import { isInNycServiceArea } from "@config/nyc-area";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { IconButton } from "../components/ui/IconButton";
import { LocateButton } from "../components/ui/LocateButton";
import { saveUserLocation } from "../lib/user-location";
import { LAYERS_PANEL_ID, LAYERS_TOGGLE_ID, LayersPanel } from "../views/LayersPanel";
import { BottomSheet, SheetProvider, useSheet } from "./BottomSheet";
import { SceneProvider, useScene } from "./scene";
import { IconArrowLeft, IconLayers } from "./shell-icons";

// MapLibre is big: the sheet paints first, the map streams in behind it.
const MapCanvas = lazy(() => import("./MapCanvas"));

/** Client-routed paths. Plain `<a href>` links to these navigate without a reload. */
function isClientPath(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/plan" ||
    pathname === "/map" ||
    pathname.startsWith("/stop/") ||
    pathname.startsWith("/route/")
  );
}

/**
 * The URL is the source of truth; this mirrors it into the scene so the map follows.
 *   /route/:id[?bus=]  -> selectedRoute, selectedBusId
 *   /stop/:id          -> selectedStopKey
 *   /?route=ID         -> selectedRoute (share links)
 * Phase 1 views may set the same fields themselves (same values); this just guarantees
 * the map is right even for views that do not.
 */
function SceneUrlSync() {
  const [path] = useLocation();
  const search = useSearch();
  const { setScene } = useScene();
  useEffect(() => {
    const qs = new URLSearchParams(search);
    const routeMatch = /^\/route\/([^/]+)/.exec(path);
    const stopMatch = /^\/stop\/([^/]+)/.exec(path);
    setScene({
      selectedRoute: routeMatch
        ? decodeURIComponent(routeMatch[1])
        : path === "/"
          ? qs.get("route") || null
          : null,
      selectedBusId: routeMatch ? qs.get("bus") || null : null,
      selectedStopKey: stopMatch ? decodeURIComponent(stopMatch[1]) : null,
    });
  }, [path, search, setScene]);
  return null;
}

/** A tapped peek sheet is too small for a freshly picked stop/route: open it to half. */
function SheetOpenOnNavigate() {
  const [path] = useLocation();
  const { snap, setSnap } = useSheet();
  const snapRef = useRef(snap);
  snapRef.current = snap;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (snapRef.current === "peek") setSnap("half");
  }, [path, setSnap]);
  return null;
}

/** Brand + layers button, pinned to the top of the map. */
function FloatingBar() {
  const { layersOpen, setLayersOpen } = useScene();
  const { snap, setSnap } = useSheet();

  const toggleLayers = () => {
    // The popover hangs under the bar: a full-height sheet would cover the map it edits.
    if (!layersOpen && snap === "full") setSnap("half");
    setLayersOpen(!layersOpen);
  };

  return (
    <header class="floating-bar">
      <Link href="/" class="floating-bar__brand" aria-label="ST, Staten Transit home">
        <span aria-hidden="true">ST</span>
      </Link>
      <span class="floating-bar__spacer" />
      <button
        type="button"
        id={LAYERS_TOGGLE_ID}
        class="icon-btn floating-bar__btn"
        aria-label="Map layers"
        title="Map layers"
        aria-expanded={layersOpen}
        aria-controls={LAYERS_PANEL_ID}
        aria-pressed={layersOpen}
        onClick={toggleLayers}
      >
        <IconLayers />
      </button>
    </header>
  );
}

/** Locate button on the map's right edge, riding just above the sheet (see --sheet-h in shell.css). */
function LocateDock() {
  const { setScene } = useScene();
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const locate = useCallback(() => {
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
        saveUserLocation(latitude, longitude);
        setScene({
          userLocation: { lat: latitude, lon: longitude },
          focus: { lat: latitude, lon: longitude, zoom: 14 },
        });
        setMessage(null);
      },
      () => {
        setLocating(false);
        setScene({ userLocation: null });
        setMessage("Turn on location to center the map.");
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  }, [setScene]);

  return (
    <div class="locate-dock">
      {message ? (
        <p class="locate-dock__status" role="status">
          {message}
        </p>
      ) : null}
      <span class="locate-dock__btn">
        <LocateButton
          label="Center map on your location"
          locating={locating}
          onClick={locate}
        />
      </span>
    </div>
  );
}

function SheetHeader({ onBack }: { onBack: () => void }) {
  return (
    <IconButton label="Back" class="sheet__back" onClick={onBack}>
      <IconArrowLeft />
    </IconButton>
  );
}

function Shell({ children }: { children: ComponentChildren }) {
  const [path, navigate] = useLocation();
  const search = useSearch();
  const navigations = useRef(0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    navigations.current += 1;
  }, [path, search]);

  const goBack = useCallback(() => {
    if (navigations.current > 0) window.history.back();
    else navigate("/", { replace: true });
  }, [navigate]);

  const onClick = useCallback(
    (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as Element | null)?.closest?.("a");
      if (!anchor) return;
      const target = anchor.getAttribute("target");
      if ((target && target !== "_self") || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin || !isClientPath(url.pathname)) return;
      e.preventDefault();
      navigate(url.pathname + url.search + url.hash);
    },
    [navigate],
  );

  return (
    <div class="shell" onClick={onClick}>
      <ErrorBoundary mapChunk>
        <Suspense fallback={<div class="shell-map" aria-hidden="true" />}>
          <MapCanvas />
        </Suspense>
      </ErrorBoundary>
      <FloatingBar />
      <LocateDock />
      <LayersPanel />
      <BottomSheet header={path === "/" ? null : <SheetHeader onBack={goBack} />}>
        <div class="sheet__inner">{children}</div>
      </BottomSheet>
      <SceneUrlSync />
      <SheetOpenOnNavigate />
    </div>
  );
}

/** Full-bleed map + the routed view in a bottom sheet (left sidebar on desktop). */
export function AppShell({ children }: { children: ComponentChildren }) {
  return (
    <SceneProvider>
      <SheetProvider>
        <Shell>{children}</Shell>
      </SheetProvider>
    </SceneProvider>
  );
}

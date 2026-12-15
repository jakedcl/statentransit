import type { ComponentChildren } from "preact";
import { lazy, Suspense } from "preact/compat";
import { useCallback, useEffect, useRef } from "preact/hooks";
import { useLocation, useSearch } from "wouter";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { FavoritesModeStrip } from "../components/FavoritesModeStrip";
import { IconButton } from "../components/ui/IconButton";
import { LayersPanel, LineFilterPicker } from "../views/LayersPanel";
import { LayersPanelBackdrop } from "../views/LayersPanelBackdrop";
import { MapControls } from "./MapControls";
import { BottomSheet, MapStripHit, SheetProvider, useSheet } from "./BottomSheet";
import { useDeviceGps } from "../hooks/useDeviceGps";
import { SheetHeaderToolsProvider, SheetHeaderToolsSlot } from "./SheetHeaderTools";
import { SceneProvider, useScene } from "./scene";
import { IconArrowLeft } from "./shell-icons";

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
    const patch: Parameters<typeof setScene>[0] = {
      selectedBusId: routeMatch ? qs.get("bus") || null : null,
      selectedStopKey: stopMatch ? decodeURIComponent(stopMatch[1]) : null,
    };
    if (routeMatch) {
      patch.selectedRoute = decodeURIComponent(routeMatch[1]);
    } else if (path === "/") {
      patch.selectedRoute = qs.get("route") || null;
    } else if (path !== "/plan") {
      patch.selectedRoute = null;
    }
    setScene(patch);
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

/** Brand bar pinned to the top of the map (map controls live in MapControls). */
function FloatingBar() {
  const [path, navigate] = useLocation();
  const goHome = useCallback(() => navigate("/", { replace: true }), [navigate]);

  return (
    <header class="floating-bar">
      {path === "/" ? (
        <span class="floating-bar__brand">Staten Transit</span>
      ) : (
        <button
          type="button"
          class="floating-bar__home"
          onClick={goHome}
          aria-label="Staten Transit home"
        >
          Staten Transit
        </button>
      )}
      <FavoritesModeStrip />
    </header>
  );
}

function SheetNavHeader({
  onBack,
  onHome,
}: {
  onBack: () => void;
  onHome: () => void;
}) {
  return (
    <>
      <IconButton label="Back" class="sheet__back" onClick={onBack}>
        <IconArrowLeft />
      </IconButton>
      <button type="button" class="sheet-home-btn" onClick={onHome} aria-label="Go home">
        Home
      </button>
      <SheetHeaderToolsSlot />
    </>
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

  const goHome = useCallback(() => navigate("/", { replace: true }), [navigate]);

  const onClick = useCallback(
    (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as Element | null)?.closest?.("a");
      if (!anchor) return;
      if (anchor.classList.contains("skip-link")) return;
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
      <a
        href="#main"
        class="skip-link"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main")?.focus({ preventScroll: false });
        }}
      >
        Skip to main content
      </a>
      <ErrorBoundary mapChunk>
        <Suspense fallback={<div class="shell-map" aria-hidden="true" />}>
          <MapCanvas />
        </Suspense>
      </ErrorBoundary>
      <BottomSheet
        header={
          path === "/" ? null : <SheetNavHeader onBack={goBack} onHome={goHome} />
        }
      >
        <div class="sheet__inner">{children}</div>
      </BottomSheet>
      <FloatingBar />
      <MapStripHit />
      <MapControls />
      <LayersPanelBackdrop />
      <LayersPanel />
      <LineFilterPicker />
      <SceneUrlSync />
      <SheetOpenOnNavigate />
    </div>
  );
}

function DeviceGpsSync() {
  useDeviceGps();
  return null;
}

/** Full-bleed map + the routed view in a bottom sheet (left sidebar on desktop). */
export function AppShell({ children }: { children: ComponentChildren }) {
  return (
    <SceneProvider>
      <DeviceGpsSync />
      <SheetProvider>
        <SheetHeaderToolsProvider>
          <Shell>{children}</Shell>
        </SheetHeaderToolsProvider>
      </SheetProvider>
    </SceneProvider>
  );
}

import type { ComponentChildren } from "preact";
import { lazy, Suspense } from "preact/compat";
import { useCallback, useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { useLocation, useSearch } from "wouter";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { FavoritesModeStrip } from "../components/FavoritesModeStrip";
import { IconButton } from "../components/ui/IconButton";
import { LayersPanel } from "../views/LayersPanel";
import { LayersPanelBackdrop } from "../views/LayersPanelBackdrop";
import { MapControls } from "./MapControls";
import { MapFilterBar } from "./MapFilterBar";
import {
  BottomSheet,
  MapStripHit,
  SheetProvider,
  useSheet,
  type SheetSnap,
} from "./BottomSheet";
import { useDeviceGps } from "../hooks/useDeviceGps";
import { SheetHeaderToolsProvider, SheetHeaderToolsSlot } from "./SheetHeaderTools";
import { EmbedScaleRoot } from "./EmbedScaleRoot";
import { WelcomeGpsOnEnter } from "../components/WelcomeGpsOnEnter";
import { isEmbedSearch } from "../lib/embed-mode";
import { SceneProvider, useScene } from "./scene";
import { FeedNotice } from "./FeedNotice";
import { ServiceBusyBanner } from "./ServiceBusyBanner";
import { IconArrowLeft, IconClose } from "./shell-icons";
import { fetchRouteLayout } from "../lib/api";
import { routeLabel } from "../lib/route-display";
import { claimHistoryVisit } from "../lib/history-visit";
import { usePageMotion } from "../lib/motion";

// MapLibre is big: the sheet paints first, the map streams in behind it.
const MapCanvas = lazy(() => import("./MapCanvas"));

/** Client-routed paths. Plain `<a href>` links to these navigate without a reload. */
function isClientPath(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/plan" ||
    pathname === "/map" ||
    pathname === "/feedback" ||
    pathname === "/privacy" ||
    pathname === "/about" ||
    pathname.startsWith("/stop/") ||
    pathname.startsWith("/route/") ||
    pathname.startsWith("/ferry/")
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
    const ferryMatch = /^\/ferry\/([^/]+)/.exec(path);
    const patch: Parameters<typeof setScene>[0] = {
      selectedBusId: routeMatch ? qs.get("bus") || null : null,
      selectedStopKey: stopMatch ? decodeURIComponent(stopMatch[1]) : null,
      selectedFerryVehicleId: ferryMatch ? decodeURIComponent(ferryMatch[1]) : null,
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

/** Favorites strip over the map when favorites mode is on (map controls live in MapControls). */
function FloatingBar() {
  return (
    <header class="floating-bar">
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
      <SheetHeaderToolsSlot />
      <button
        type="button"
        class="sheet-home-btn"
        onClick={onHome}
        aria-label="Go home"
        title="Go home"
      >
        <IconClose />
      </button>
    </>
  );
}

/**
 * Like a native stack: a new page opens at its top, and going back returns to where you were.
 */
function useNavigationStackMemory(
  path: string,
  snap: SheetSnap,
  setSnap: (next: SheetSnap) => void,
): void {
  const savedScroll = useRef(new Map<number, number>());
  const savedSnap = useRef(new Map<number, SheetSnap>());
  const snapRef = useRef(snap);
  snapRef.current = snap;
  useLayoutEffect(() => {
    const content = document.getElementById("main");
    if (!content) return;
    // A tagged history entry is one we have been on before, so this is Back or Forward. (A
    // popstate flag would not do: the router may render the page before our listener runs.)
    const { visit, returning: known } = claimHistoryVisit();
    if (!known) savedScroll.current.set(visit, 0);
    const rememberedSnap = savedSnap.current.get(visit);
    if (known && rememberedSnap) setSnap(rememberedSnap);

    const wanted = savedScroll.current.get(visit) ?? 0;
    let restoring = wanted > 0;
    const grown = new ResizeObserver(() => {
      if (!restoring) return;
      content.scrollTop = wanted;
      if (content.scrollTop >= wanted - 1) stopRestoring();
    });
    const stopRestoring = () => {
      restoring = false;
      grown.disconnect();
    };
    const tryScroll = () => {
      if (wanted <= 0) return;
      content.scrollTop = wanted;
      if (content.scrollTop >= wanted - 1) stopRestoring();
    };
    const timer = window.setTimeout(stopRestoring, 1500);
    // The list or sheet height can land a few frames after the route; retry until it sticks.
    tryScroll();
    if (rememberedSnap) {
      requestAnimationFrame(() => {
        tryScroll();
        requestAnimationFrame(tryScroll);
      });
    }
    if (restoring && content.firstElementChild) grown.observe(content.firstElementChild);

    const remember = () => {
      if (!restoring) savedScroll.current.set(visit, content.scrollTop);
    };
    content.addEventListener("scroll", remember, { passive: true });
    // Scroll events lag by a frame. A tap that leaves the page is the last moment to read where you
    // are: by cleanup the next page is in place and has cut scrollTop down to its own height.
    window.addEventListener("click", remember, { capture: true });
    content.addEventListener("pointerdown", stopRestoring, { passive: true });
    content.addEventListener("wheel", stopRestoring, { passive: true });
    return () => {
      savedSnap.current.set(visit, snapRef.current);
      window.clearTimeout(timer);
      stopRestoring();
      content.removeEventListener("scroll", remember);
      window.removeEventListener("click", remember, { capture: true });
      content.removeEventListener("pointerdown", stopRestoring);
      content.removeEventListener("wheel", stopRestoring);
    };
  }, [path, setSnap]);
}

/** Start loading a route's stops on press, a beat before the click arrives. */
function prefetchOnPress(e: PointerEvent): void {
  const href = (e.target as Element | null)?.closest?.("a")?.getAttribute("href");
  const route = href?.match(/^\/route\/([^/?#]+)/)?.[1];
  if (route) void fetchRouteLayout(routeLabel(decodeURIComponent(route))).catch(() => undefined);
}

function Shell({
  children,
  embedShowcase,
}: {
  children: ComponentChildren;
  embedShowcase: boolean;
}) {
  const [path, navigate] = useLocation();
  const search = useSearch();
  const { embedShowcase: sceneEmbed } = useScene();
  const lite = embedShowcase || sceneEmbed;
  const { snap, setSnap } = useSheet();
  useNavigationStackMemory(path, snap, setSnap);
  usePageMotion(path);
  const navigations = useRef(0);
  const seenVisit = useRef<number | null>(null);
  useEffect(() => {
    // Count a new history entry only. Replacing the plan query keeps the same
    // visit, and Back or Forward returns to a visit we already counted.
    const { visit, returning } = claimHistoryVisit();
    if (seenVisit.current === null) {
      seenVisit.current = visit;
      return;
    }
    if (!returning && visit !== seenVisit.current) navigations.current += 1;
    seenVisit.current = visit;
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
      if (lite && (url.pathname !== "/" || !isEmbedSearch(url.search))) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      navigate(url.pathname + url.search + url.hash);
    },
    [navigate, lite],
  );

  return (
    <div
      class={`shell${lite ? " shell--embed" : ""}`}
      onClick={onClick}
      onPointerDown={prefetchOnPress}
    >
      <ServiceBusyBanner />
      <FeedNotice />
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
      {lite ? null : (
        <>
          <FloatingBar />
          <MapStripHit />
          <MapFilterBar />
          <MapControls />
          <LayersPanelBackdrop />
          <LayersPanel />
        </>
      )}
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
export function AppShell({
  children,
  embedShowcase = false,
}: {
  children: ComponentChildren;
  embedShowcase?: boolean;
}) {
  const inner = (
    <SceneProvider>
      {embedShowcase ? null : <DeviceGpsSync />}
      {embedShowcase ? null : <WelcomeGpsOnEnter />}
      <SheetProvider forceDesktop={embedShowcase}>
        <SheetHeaderToolsProvider>
          <Shell embedShowcase={embedShowcase}>{children}</Shell>
        </SheetHeaderToolsProvider>
      </SheetProvider>
    </SceneProvider>
  );
  if (embedShowcase) {
    return <EmbedScaleRoot>{inner}</EmbedScaleRoot>;
  }
  return inner;
}

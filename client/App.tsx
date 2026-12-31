import { useCallback, useState } from "preact/hooks";
import { useEffect } from "preact/hooks";
import { lazy, Suspense } from "preact/compat";
import { Redirect, Route, Switch, useLocation, useRoute, useSearch } from "wouter";
import { preloadable } from "./lib/preloadable";
import { HomeView } from "./views/HomeView";
import { EmbedHomeView } from "./views/EmbedHomeView";
import { isEmbedSearch } from "./lib/embed-mode";
import { isReturningAppUser, markWelcomeSeen, setPendingWelcomeGps } from "./lib/welcome";
import type { WelcomeEnterOptions } from "./views/WelcomeView";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { E2eThrowProbe } from "./components/E2eThrowProbe";
import { StateBlock } from "./components/ui/StateBlock";
import { AppShell } from "./shell/AppShell";
import { SITE_BRAND, SITE_TITLE } from "@config/site-share";
import { isFerryStopId } from "@config/multimodal-hubs";

// Heavy pages load on demand so the first screen stays small.
const StopView = preloadable(() => import("./views/StopView").then((m) => m.StopView));
const FerryTerminalView = preloadable(() =>
  import("./views/FerryTerminalView").then((m) => m.FerryTerminalView),
);
const FerryVehicleView = preloadable(() =>
  import("./views/FerryVehicleView").then((m) => m.FerryVehicleView),
);
const RouteView = preloadable(() => import("./views/RouteView").then((m) => m.RouteView));
const PlanView = preloadable(() => import("./views/PlanView").then((m) => m.PlanView));
const FeedbackView = preloadable(() =>
  import("./views/FeedbackView").then((m) => m.FeedbackView),
);
const PrivacyView = preloadable(() =>
  import("./views/PrivacyView").then((m) => m.PrivacyView),
);
const AboutView = preloadable(() =>
  import("./views/AboutView").then((m) => m.AboutView),
);
const CaseStudyView = lazy(() =>
  import("./views/CaseStudyView").then((m) => ({ default: m.CaseStudyView })),
);
const WelcomeView = lazy(() =>
  import("./views/WelcomeView").then((m) => ({ default: m.WelcomeView })),
);

function NotFoundPage() {
  useEffect(() => {
    document.title = `Not found · ${SITE_BRAND}`;
    return () => {
      document.title = SITE_TITLE;
    };
  }, []);

  return (
    <StateBlock
      message="That page isn't here."
      action={
        <a href="/" class="ui-btn ui-btn--secondary">
          Go to Arrivals
        </a>
      }
    />
  );
}

/** The old /map page is the home map now; keep query params (?zoom=, ?route=). */
function MapRedirect() {
  const search = useSearch();
  return <Redirect to={search ? `/?${search}` : "/"} replace />;
}

const PRELOAD_AFTER_MS = 1_500;

function applyWelcomeEnter(options?: WelcomeEnterOptions) {
  markWelcomeSeen();
  if (options?.withGps) setPendingWelcomeGps();
}

function WelcomeLandingRoute({ onEnterApp }: { onEnterApp: () => void }) {
  return (
    <Suspense fallback={<p class="state-friendly">Loading…</p>}>
      <WelcomeView
        onEnterApp={(options) => {
          applyWelcomeEnter(options);
          onEnterApp();
        }}
      />
    </Suspense>
  );
}

function WelcomeOnlyRoute() {
  const [, navigate] = useLocation();
  const enter = useCallback(() => {
    navigate("/", { replace: true });
  }, [navigate]);

  return (
    <Suspense fallback={<p class="state-friendly">Loading…</p>}>
      <WelcomeView
        onEnterApp={(options) => {
          applyWelcomeEnter(options);
          enter();
        }}
      />
    </Suspense>
  );
}

function HomeRoute() {
  const search = useSearch();
  return isEmbedSearch(search) ? <EmbedHomeView /> : <HomeView />;
}

function StopRoute() {
  const [, params] = useRoute("/stop/:id");
  const stopId = decodeURIComponent(params?.id ?? "");
  return isFerryStopId(stopId) ? (
    <FerryTerminalView />
  ) : (
    <StopView />
  );
}

function ShellRoutes() {
  useEffect(() => {
    const id = window.setTimeout(() => {
      for (const page of [StopView, FerryTerminalView, FerryVehicleView, RouteView, PlanView])
        void page.preload();
    }, PRELOAD_AFTER_MS);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <Suspense fallback={<p class="state-friendly">Loading…</p>}>
      <Switch>
        <Route path="/" component={HomeRoute} />
        <Route path="/plan" component={PlanView} />
        <Route path="/feedback" component={FeedbackView} />
        <Route path="/privacy" component={PrivacyView} />
        <Route path="/about" component={AboutView} />
        <Route path="/map" component={MapRedirect} />
        <Route path="/stop/:id" component={StopRoute} />
        <Route path="/ferry/:id" component={FerryVehicleView} />
        <Route path="/route/:id" component={RouteView} />
        <Route component={NotFoundPage} />
      </Switch>
    </Suspense>
  );
}

/**
 * One AppShell for every in-app route so the map does not remount on back navigation.
 * First visit at `/` alone skips the shell and shows the welcome page.
 */
function AppEntry() {
  const [path] = useLocation();
  const search = useSearch();
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);
  const embedShowcase = path === "/" && isEmbedSearch(search);
  const showWelcome =
    path === "/" &&
    !embedShowcase &&
    !welcomeDismissed &&
    !isReturningAppUser();

  if (showWelcome) {
    return <WelcomeLandingRoute onEnterApp={() => setWelcomeDismissed(true)} />;
  }

  return (
    <AppShell embedShowcase={embedShowcase}>
      <ShellRoutes />
    </AppShell>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <E2eThrowProbe />
      <Switch>
        <Route path="/casestudy">
          <Suspense fallback={<p class="state-friendly">Loading…</p>}>
            <CaseStudyView />
          </Suspense>
        </Route>
        <Route path="/welcome" component={WelcomeOnlyRoute} />
        <Route>
          <AppEntry />
        </Route>
      </Switch>
    </ErrorBoundary>
  );
}
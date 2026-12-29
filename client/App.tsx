import { useEffect } from "preact/hooks";
import { lazy, Suspense } from "preact/compat";
import { Redirect, Route, Switch, useLocation, useSearch } from "wouter";
import { preloadable } from "./lib/preloadable";
import { HomeView } from "./views/HomeView";
import { EmbedHomeView } from "./views/EmbedHomeView";
import { isEmbedSearch } from "./lib/embed-mode";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { E2eThrowProbe } from "./components/E2eThrowProbe";
import { StateBlock } from "./components/ui/StateBlock";
import { AppShell } from "./shell/AppShell";
import { SITE_BRAND, SITE_TITLE } from "@config/site-share";

// Heavy pages load on demand so the first screen stays small.
const StopView = preloadable(() => import("./views/StopView").then((m) => m.StopView));
const RouteView = preloadable(() => import("./views/RouteView").then((m) => m.RouteView));
const PlanView = preloadable(() => import("./views/PlanView").then((m) => m.PlanView));
const FeedbackView = preloadable(() =>
  import("./views/FeedbackView").then((m) => m.FeedbackView),
);
const PrivacyView = preloadable(() =>
  import("./views/PrivacyView").then((m) => m.PrivacyView),
);
const CaseStudyView = lazy(() =>
  import("./views/CaseStudyView").then((m) => ({ default: m.CaseStudyView })),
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

function HomeRoute() {
  const search = useSearch();
  return isEmbedSearch(search) ? <EmbedHomeView /> : <HomeView />;
}

function MainRoutes() {
  // Once the first screen has settled, fetch the other pages so opening one is instant.
  useEffect(() => {
    const id = window.setTimeout(() => {
      for (const page of [StopView, RouteView, PlanView]) void page.preload();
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
        <Route path="/map" component={MapRedirect} />
        <Route path="/stop/:id" component={StopView} />
        <Route path="/route/:id" component={RouteView} />
        <Route component={NotFoundPage} />
      </Switch>
    </Suspense>
  );
}

function EmbedAwareShell() {
  const [path] = useLocation();
  const search = useSearch();
  const embedShowcase = path === "/" && isEmbedSearch(search);
  return (
    <AppShell embedShowcase={embedShowcase}>
      <MainRoutes />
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
        <Route>
          <EmbedAwareShell />
        </Route>
      </Switch>
    </ErrorBoundary>
  );
}

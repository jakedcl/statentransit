import { useEffect } from "preact/hooks";
import { lazy, Suspense } from "preact/compat";
import { Redirect, Route, Switch, useSearch } from "wouter";
import { HomeView } from "./views/HomeView";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { E2eThrowProbe } from "./components/E2eThrowProbe";
import { StateBlock } from "./components/ui/StateBlock";
import { AppShell } from "./shell/AppShell";
import { SITE_BRAND, SITE_TITLE } from "@config/site-share";

// Heavy pages load on demand so the first screen stays small.
const StopView = lazy(() => import("./views/StopView").then((m) => ({ default: m.StopView })));
const RouteView = lazy(() => import("./views/RouteView").then((m) => ({ default: m.RouteView })));
const PlanView = lazy(() => import("./views/PlanView").then((m) => ({ default: m.PlanView })));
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

function MainRoutes() {
  return (
    <Suspense fallback={<p class="state-friendly">Loading…</p>}>
      <Switch>
        <Route path="/" component={HomeView} />
        <Route path="/plan" component={PlanView} />
        <Route path="/map" component={MapRedirect} />
        <Route path="/stop/:id" component={StopView} />
        <Route path="/route/:id" component={RouteView} />
        <Route component={NotFoundPage} />
      </Switch>
    </Suspense>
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
          <AppShell>
            <MainRoutes />
          </AppShell>
        </Route>
      </Switch>
    </ErrorBoundary>
  );
}

import { useEffect } from "preact/hooks";
import { lazy, Suspense } from "preact/compat";
import { Redirect, Route, Switch, useSearch } from "wouter";
import { HomeView } from "./views/HomeView";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { E2eThrowProbe } from "./components/E2eThrowProbe";
import { StateBlock } from "./components/ui/StateBlock";
import { AppShell } from "./shell/AppShell";

// Heavy pages load on demand so the first screen stays small.
const StopView = lazy(() => import("./views/StopView").then((m) => ({ default: m.StopView })));
const RouteView = lazy(() => import("./views/RouteView").then((m) => ({ default: m.RouteView })));
const PlanView = lazy(() => import("./views/PlanView").then((m) => ({ default: m.PlanView })));

function NotFoundPage() {
  useEffect(() => {
    document.title = "Not found · Staten Transit";
    return () => {
      document.title = "Staten Transit";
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

export function App() {
  return (
    <AppShell>
      <ErrorBoundary>
        <E2eThrowProbe />
        <Suspense fallback={<p class="state-friendly">Loading…</p>}>
          <Switch>
<<<<<<< HEAD
            <Route path="/" component={HomeView} />
            <Route path="/plan" component={PlanView} />
=======
            <Route path="/">{() => <HomePage showMap={false} />}</Route>
            <Route path="/plan" component={PlanView} />
>>>>>>> p1-plan
            <Route path="/map" component={MapRedirect} />
            <Route path="/stop/:id" component={StopView} />
            <Route path="/route/:id" component={RouteView} />
            <Route component={NotFoundPage} />
          </Switch>
        </Suspense>
      </ErrorBoundary>
    </AppShell>
  );
}

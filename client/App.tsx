import { useEffect } from "preact/hooks";
import { lazy, Suspense } from "preact/compat";
import { Redirect, Route, Switch, useSearch } from "wouter";
import { HomePage } from "./pages/Home";
import { StopPage } from "./pages/StopPage";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { E2eThrowProbe } from "./components/E2eThrowProbe";
import { StateBlock } from "./components/ui/StateBlock";
import { AppShell } from "./shell/AppShell";

// Heavy pages load on demand so the first screen stays small.
const RoutePage = lazy(() => import("./pages/RoutePage").then((m) => ({ default: m.RoutePage })));
const TripPlannerPage = lazy(() =>
  import("./pages/TripPlannerPage").then((m) => ({ default: m.TripPlannerPage })),
);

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
            <Route path="/">{() => <HomePage showMap={false} />}</Route>
            <Route path="/plan" component={TripPlannerPage} />
            <Route path="/map" component={MapRedirect} />
            <Route path="/stop/:id" component={StopPage} />
            <Route path="/route/:id" component={RoutePage} />
            <Route component={NotFoundPage} />
          </Switch>
        </Suspense>
      </ErrorBoundary>
    </AppShell>
  );
}

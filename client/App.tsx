import { useEffect } from "preact/hooks";
import { lazy, Suspense } from "preact/compat";
import { Route, Switch, useLocation } from "wouter";
import { HomePage } from "./pages/Home";
import { StopPage } from "./pages/StopPage";
import { Header } from "./components/ui/Header";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { E2eThrowProbe } from "./components/E2eThrowProbe";
import { StateBlock } from "./components/ui/StateBlock";

// Heavy map pages load on demand so the arrivals screen stays small.
const RoutePage = lazy(() => import("./pages/RoutePage").then((m) => ({ default: m.RoutePage })));
const TripPlannerPage = lazy(() =>
  import("./pages/TripPlannerPage").then((m) => ({ default: m.TripPlannerPage })),
);
const NetworkMapPage = lazy(() =>
  import("./pages/NetworkMapPage").then((m) => ({ default: m.NetworkMapPage })),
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

export function App() {
  const [path] = useLocation();
  const mode =
    path === "/map"
      ? "map"
      : path === "/plan"
        ? "plan"
        : path === "/"
          ? "arrivals"
          : "";

  return (
    <div class={`app-frame${mode ? ` app-frame--${mode}` : ""}`}>
      <Header />
      <main class="main" id="main">
        <div class={`main-inner${mode ? ` main-inner--${mode}` : ""}`}>
          <ErrorBoundary>
            <E2eThrowProbe />
            <Suspense fallback={<p class="state-friendly">Loading…</p>}>
            <Switch>
              <Route path="/" component={HomePage} />
              <Route path="/plan" component={TripPlannerPage} />
              <Route path="/map" component={NetworkMapPage} />
              <Route path="/stop/:id" component={StopPage} />
              <Route path="/route/:id" component={RoutePage} />
              <Route component={NotFoundPage} />
            </Switch>
            </Suspense>
          </ErrorBoundary>
        </div>
      </main>
    </div>
  );
}
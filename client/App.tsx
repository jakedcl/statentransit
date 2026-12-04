import { useEffect } from "preact/hooks";
import { Route, Switch, useLocation } from "wouter";
import { HomePage } from "./pages/Home";
import { RoutePage } from "./pages/RoutePage";
import { StopPage } from "./pages/StopPage";
import { TripPlannerPage } from "./pages/TripPlannerPage";
import { NetworkMapPage } from "./pages/NetworkMapPage";
import { Header } from "./components/ui/Header";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { E2eThrowProbe } from "./components/E2eThrowProbe";
import { StateBlock } from "./components/ui/StateBlock";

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
            <Switch>
              <Route path="/" component={HomePage} />
              <Route path="/plan" component={TripPlannerPage} />
              <Route path="/map" component={NetworkMapPage} />
              <Route path="/stop/:id" component={StopPage} />
              <Route path="/route/:id" component={RoutePage} />
              <Route component={NotFoundPage} />
            </Switch>
          </ErrorBoundary>
        </div>
      </main>
    </div>
  );
}
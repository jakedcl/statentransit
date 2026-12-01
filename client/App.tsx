import { Route, Switch } from "wouter";
import { HomePage } from "./pages/Home";
import { RoutePage } from "./pages/RoutePage";
import { StopPage } from "./pages/StopPage";
import { TripPlannerPage } from "./pages/TripPlannerPage";

export function App() {
  return (
    <div class="app-frame">
      <header class="site-header">
        <div class="brand">
          <p class="eyebrow">MTA bus arrivals</p>
          <h1>
            <a href="/">Staten Transit</a>
          </h1>
          <nav class="site-nav" aria-label="Site">
            <a href="/" class="site-nav-link">
              Arrivals
            </a>
            <a href="/plan" class="site-nav-link">
              Plan trip
            </a>
          </nav>
        </div>
      </header>
      <main class="main" id="main">
        <div class="main-inner">
          <Switch>
            <Route path="/" component={HomePage} />
            <Route path="/plan" component={TripPlannerPage} />
            <Route path="/stop/:id" component={StopPage} />
            <Route path="/route/:id" component={RoutePage} />
            <Route>
              <p class="state-friendly">
                That page isn’t here. Try <a href="/">Home</a>.
              </p>
            </Route>
          </Switch>
        </div>
      </main>
    </div>
  );
}
import { Route, Switch } from "wouter";
import { HomePage } from "./pages/Home";
import { RoutePage } from "./pages/RoutePage";
import { StopPage } from "./pages/StopPage";
import { TripPlannerPage } from "./pages/TripPlannerPage";
import { NetworkMapPage } from "./pages/NetworkMapPage";
import { SiteNav } from "./components/SiteNav";
import { useLocation } from "wouter";

export function App() {
  const [path] = useLocation();
  const mapMode = path === "/map";

  return (
    <div class={`app-frame${mapMode ? " app-frame--map" : ""}`}>
      <header class="site-header">
        <div class="brand">
          <p class="eyebrow">MTA bus arrivals</p>
          <h1>
            <a href="/">Staten Transit</a>
          </h1>
          <SiteNav />
        </div>
      </header>
      <main class="main" id="main">
        <div class={mapMode ? "main-inner main-inner--map" : "main-inner"}>
          <Switch>
            <Route path="/" component={HomePage} />
            <Route path="/plan" component={TripPlannerPage} />
            <Route path="/map" component={NetworkMapPage} />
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
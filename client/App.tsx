import { Route, Switch } from "wouter";
import { HomePage } from "./pages/Home";
import { RoutePage } from "./pages/RoutePage";
import { StopPage } from "./pages/StopPage";
import { TripPlannerPage } from "./pages/TripPlannerPage";
import { NetworkMapPage } from "./pages/NetworkMapPage";
import { Header } from "./components/ui/Header";
import { useLocation } from "wouter";

export function App() {
  const [path] = useLocation();
  const mapMode = path === "/map";

  return (
    <div class={`app-frame${mapMode ? " app-frame--map" : ""}`}>
      <Header />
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
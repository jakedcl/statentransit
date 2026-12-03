import { Route, Switch, useLocation } from "wouter";
import { HomePage } from "./pages/Home";
import { RoutePage } from "./pages/RoutePage";
import { StopPage } from "./pages/StopPage";
import { TripPlannerPage } from "./pages/TripPlannerPage";
import { NetworkMapPage } from "./pages/NetworkMapPage";
import { Header } from "./components/ui/Header";

export function App() {
  const [path] = useLocation();
  const mode = path === "/map" ? "map" : path === "/plan" ? "plan" : "";

  return (
    <div class={`app-frame${mode ? ` app-frame--${mode}` : ""}`}>
      <Header />
      <main class="main" id="main">
        <div class={`main-inner${mode ? ` main-inner--${mode}` : ""}`}>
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

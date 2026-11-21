import { Route, Switch } from "wouter";
import { HomePage } from "./pages/Home";
import { RoutePage } from "./pages/RoutePage";
import { StopPage } from "./pages/StopPage";

export function App() {
  return (
    <div class="app-shell">
      <header class="site-header">
        <div class="brand">
          <p class="eyebrow">NYC bus arrivals</p>
          <h1>
            <a href="/">Staten Transit</a>
          </h1>
        </div>
      </header>
      <main class="main">
        <Switch>
          <Route path="/" component={HomePage} />
          <Route path="/stop/:id" component={StopPage} />
          <Route path="/route/:id" component={RoutePage} />
          <Route>404 — use Home or /stop/:id or /route/:id</Route>
        </Switch>
      </main>
    </div>
  );
}
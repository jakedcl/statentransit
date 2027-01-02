import "./fonts.css";
import { render } from "preact";
import { App } from "./App";
import { startErrorReporting } from "./lib/error-reporting";
import { installChunkReloadGuard } from "./lib/reload-once";

installChunkReloadGuard();
startErrorReporting();

// iOS Safari only applies :active styles when the page listens for touches.
document.addEventListener("touchstart", () => undefined, { passive: true });

render(<App />, document.getElementById("app")!);

if (new URLSearchParams(location.search).get("planSpeed") === "1") {
  void import("./lib/plan-speed").then((mod) => mod.runPlanSpeedCheck());
}
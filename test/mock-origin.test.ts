import { describe, expect, it } from "vitest";
import {
  maybeRewriteUpstreamUrl,
  rewriteUpstreamUrl,
} from "../src/upstream/mock-origin";

describe("mock upstream rewrite", () => {
  it("leaves URL unchanged when mock origin unset", () => {
    const url = new URL("https://bustime.mta.info/api/siri/stop-monitoring.json?x=1");
    const out = maybeRewriteUpstreamUrl(url, {});
    expect(out.href).toBe(url.href);
  });

  it("rewrites host and keeps path and query", () => {
    const url = new URL(
      "https://nominatim.openstreetmap.org/reverse?lat=40.6&lon=-74.1",
    );
    const out = rewriteUpstreamUrl(url, "http://127.0.0.1:8799");
    expect(out.origin).toBe("http://127.0.0.1:8799");
    expect(out.pathname).toBe("/reverse");
    expect(out.searchParams.get("lat")).toBe("40.6");
  });
});
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listEnabledAgencies } from "../config/agencies";
import app from "../src/index";

const origin = "https://statentransit.test";
const env = {} as Parameters<typeof app.request>[2];

describe("GET /api/agencies", () => {
  beforeEach(() => {
    const stored = new Map<string, Response>();
    vi.stubGlobal("caches", {
      default: {
        match: async (request: Request) => stored.get(request.url)?.clone(),
        put: async (request: Request, response: Response) => {
          stored.set(request.url, response.clone());
        },
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("returns enabled agencies from the registry", async () => {
    const res = await app.request(origin + "/api/agencies", undefined, env);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=3600");
    const body = (await res.json()) as {
      agencies: Array<{
        id: string;
        name: string;
        mode: string;
        enabled: boolean;
        attribution: string;
        fareNote: string | null;
      }>;
    };
    const enabled = listEnabledAgencies();
    expect(body.agencies).toHaveLength(enabled.length);
    expect(body.agencies.map((a) => a.id)).toEqual(enabled.map((a) => a.id));
    for (const [i, agency] of enabled.entries()) {
      expect(body.agencies[i]).toEqual({
        id: agency.id,
        name: agency.name,
        mode: agency.mode,
        enabled: agency.enabled,
        attribution: agency.attribution,
        fareNote: agency.defaultFareNote ?? null,
      });
    }
    expect(body.agencies.every((a) => a.enabled)).toBe(true);
    expect(body.agencies.some((a) => a.id === "nyc-ferry")).toBe(false);
  });

  it("does not collide with /api/agencies/:agencyId/routes", async () => {
    const list = await app.request(origin + "/api/agencies", undefined, env);
    expect(list.status).toBe(200);
    const routes = await app.request(
      origin + "/api/agencies/MTA%20NYCT/routes",
      undefined,
      env,
    );
    expect(routes.status).toBe(200);
    const payload = (await routes.json()) as { routes: unknown[] };
    expect(Array.isArray(payload.routes)).toBe(true);
  });
});

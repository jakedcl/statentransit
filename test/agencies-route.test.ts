import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_AGENCY_ID,
  getAgency,
  listEnabledPublicAgencies,
} from "../config/agencies";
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

  it("returns enabled agencies from the registry with public fields only", async () => {
    const res = await app.request(origin + "/api/agencies", undefined, env);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=86400");
    expect(res.headers.get("Content-Type")).toMatch(/application\/json/);

    const body = (await res.json()) as {
      agencies: Array<Record<string, unknown>>;
    };
    expect(body.agencies).toEqual(listEnabledPublicAgencies());
    expect(body.agencies.map((a) => a.id)).toEqual([
      DEFAULT_AGENCY_ID,
      "nyc-dot-siferry",
      "nyc-ferry",
    ]);

    const mta = getAgency(DEFAULT_AGENCY_ID);
    expect(body.agencies[0]).toEqual({
      id: mta.id,
      name: mta.shortName,
      mode: mta.mode,
      attribution: mta.attribution,
      fareNote: mta.defaultFareNote ?? null,
    });
    expect(body.agencies[0]).not.toHaveProperty("feedStaticUrl");
    expect(body.agencies[0]).not.toHaveProperty("enabled");
    expect(JSON.stringify(body)).not.toMatch(/PATH|NJT/i);
    expect(JSON.stringify(body)).toMatch(/NYC Ferry/);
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

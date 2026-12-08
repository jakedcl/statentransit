import { describe, expect, it } from "vitest";
import {
  buildNetworkStopClusters,
  resolveStopClusterByKey,
} from "../client/lib/network-map-stop-clusters";
import type { NetworkMapData } from "../client/lib/types";

const data: NetworkMapData = {
  builtAt: "x",
  shapes: {},
  stops: {
    a: ["Hylan Blvd / Richmond Ave", 40.612, -74.074],
    b: ["Hylan Blvd / Richmond Ave", 40.61202, -74.07401],
    c: ["Victory Blvd", 40.615, -74.08],
  },
  routes: {
    SIM3C: {
      directions: [{ directionId: 0, shapeRef: "s1", stopIds: ["a"] }],
    },
    SIM3: {
      directions: [{ directionId: 0, shapeRef: "s1", stopIds: ["b"] }],
    },
    SIM4: {
      directions: [{ directionId: 0, shapeRef: "s2", stopIds: ["c"] }],
    },
  },
};

import { MOCK_NETWORK_MAP } from "./e2e/network-map-fixtures";

const MERGED_FIXTURE = {
  ...MOCK_NETWORK_MAP,
  stops: {
    "200535": ["Hylan Blvd / Richmond Ave", 40.612, -74.074],
    "200536": ["Hylan Blvd / Richmond Ave", 40.61202, -74.07401],
  },
  routes: {
    SIM3C: {
      directions: [
        { directionId: 0, shapeRef: "sim3c0", stopIds: ["200535"] as string[] },
      ],
    },
    SIM3: {
      directions: [
        { directionId: 0, shapeRef: "sim3c0", stopIds: ["200536"] as string[] },
      ],
    },
  },
};

describe("buildNetworkStopClusters", () => {
  it("merges e2e fixture stops", () => {
    const clusters = buildNetworkStopClusters(MERGED_FIXTURE as NetworkMapData);
    expect(clusters.some((c) => c.stopIds.length === 2)).toBe(true);
  });
  it("merges Willowbrook Pk and Park within 40 meters", () => {
    const clusters = buildNetworkStopClusters({
      ...data,
      stops: {
        a: ["VICTORY BLVD / WILLOWBROOK PARK", 40.6087, -74.153],
        b: ["VICTORY BLVD/WILLOWBROOK PK", 40.60904, -74.153],
        c: ["VICTORY BLVD / WILLOWBROOK RD", 40.60871, -74.153],
      },
    });
    expect(clusters).toHaveLength(2);
    expect(clusters.find((cluster) => cluster.key === "a+b")).toMatchObject({
      name: "VICTORY BLVD/WILLOWBROOK PK",
      stopIds: ["a", "b"],
      routes: ["SIM3", "SIM3C"],
    });
  });

  it("merges coincident stops on different lines", () => {
    const clusters = buildNetworkStopClusters(data);
    const merged = clusters.find((c) => c.stopIds.length === 2);
    expect(merged).toBeDefined();
    expect(merged!.stopIds.sort()).toEqual(["a", "b"]);
    expect(merged!.routes.sort()).toEqual(["SIM3", "SIM3C"]);
    expect(clusters.some((c) => c.stopIds.includes("c"))).toBe(true);
  });

  it("resolveStopClusterByKey matches merged keys or a single stop id", () => {
    const clusters = buildNetworkStopClusters(data);
    const merged = clusters.find((c) => c.stopIds.length === 2)!;
    expect(resolveStopClusterByKey(clusters, merged.key)).toBe(merged);
    expect(resolveStopClusterByKey(clusters, "a")).toBe(merged);
    expect(resolveStopClusterByKey(clusters, "missing")).toBeUndefined();
  });
});

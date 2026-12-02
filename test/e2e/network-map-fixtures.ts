export const MOCK_NETWORK_MAP = {
  builtAt: "2020-01-01T00:00:00.000Z",
  routeCount: 2,
  shapes: {
    sim3c0: [
      [40.612, -74.074],
      [40.645, -74.085],
    ],
  },
  stops: {
    "200535": ["Hylan Blvd / Richmond Ave", 40.612, -74.074],
    "200536": ["Hylan Blvd / Richmond Ave", 40.61202, -74.07401],
  },
  routes: {
    SIM3C: {
      directions: [
        {
          directionId: 0,
          shapeRef: "sim3c0",
          stopIds: ["200535"],
        },
      ],
    },
    SIM3: {
      directions: [
        {
          directionId: 0,
          shapeRef: "sim3c0",
          stopIds: ["200535"],
        },
      ],
    },
  },
};

export const MOCK_NETWORK_VEHICLES_EMPTY = {
  asOf: new Date().toISOString(),
  fetchedAt: new Date().toISOString(),
  source: "fixture",
  routes: ["SIM3C", "SIM3"],
  upstreamCalls: 1,
  fetchMode: "operator",
  vehicles: [],
};
export const MOCK_NETWORK_MAP = {
  builtAt: "2020-01-01T00:00:00.000Z",
  routes: {
    SIM3C: {
      directions: [
        {
          directionId: 0,
          shape: [
            [40.612, -74.074],
            [40.645, -74.085],
          ],
          stops: [
            {
              id: "200535",
              name: "Hylan Blvd / Richmond Ave",
              lat: 40.612,
              lon: -74.074,
            },
          ],
        },
      ],
    },
  },
};

export const MOCK_NETWORK_VEHICLES_EMPTY = {
  asOf: new Date().toISOString(),
  fetchedAt: new Date().toISOString(),
  source: "fixture",
  routes: ["SIM3C"],
  vehicles: [],
};
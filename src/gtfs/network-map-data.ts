import data from "../data/gtfs-network-map.json";

export type NetworkMapStop = {
  id: string;
  name: string;
  lat: number;
  lon: number;
};

export type NetworkMapDirection = {
  directionId: number;
  shape: [number, number][];
  stops: NetworkMapStop[];
};

export type NetworkMapRoute = {
  directions: NetworkMapDirection[];
};

export type NetworkMapData = {
  builtAt: string;
  sourceUrl: string;
  routes: Record<string, NetworkMapRoute>;
};

export const networkMapData = data as unknown as NetworkMapData;
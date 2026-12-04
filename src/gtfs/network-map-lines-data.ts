import lines from "../data/network-map-lines.json";

export type NetworkMapLinesArtifact = {
  builtAt: string;
  etag: string;
  lines: {
    type: "FeatureCollection";
    features: unknown[];
  };
  chevrons: {
    type: "FeatureCollection";
    features: unknown[];
  };
  stops: {
    type: "FeatureCollection";
    features: unknown[];
  };
  stats?: {
    lineFeatures: number;
    chevronFeatures: number;
    stopFeatures: number;
  };
};

export const networkMapLinesData = lines as unknown as NetworkMapLinesArtifact;
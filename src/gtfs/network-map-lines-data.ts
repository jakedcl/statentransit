import packed from "../data/network-map-lines.packed.json";
import { unpackLinesArtifact } from "./lines-pack";

export type NetworkMapLinesArtifact = {
  builtAt: string;
  etag: string;
  geometrySource: string | null;
  lines: {
    type: "FeatureCollection";
    features: unknown[];
  };
  stops: {
    type: "FeatureCollection";
    features: unknown[];
  };
  stats?: {
    lineFeatures: number;
    stopFeatures: number;
  };
};

/** Line geometry ships polyline-packed in the bundle and is expanded once at load. */
export const networkMapLinesData = unpackLinesArtifact(
  packed as unknown as Parameters<typeof unpackLinesArtifact>[0],
) as unknown as NetworkMapLinesArtifact;
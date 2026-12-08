/**
 * Google-style polyline codec at 5 decimal places (~1 m), for [lon, lat] runs.
 * Used to pack route geometry in the Worker bundle; decoding is exact for
 * coordinates already rounded to 5 decimals (integer / 1e5 is correctly rounded).
 */

export type LonLat = [number, number];

function encodeInt(value: number, out: string[]): void {
  let v = value < 0 ? ~(value << 1) : value << 1;
  while (v >= 0x20) {
    out.push(String.fromCharCode((0x20 | (v & 0x1f)) + 63));
    v >>= 5;
  }
  out.push(String.fromCharCode(v + 63));
}

export function encodePolyline(coords: ReadonlyArray<readonly [number, number]>): string {
  const out: string[] = [];
  let pLon = 0;
  let pLat = 0;
  for (const [lon, lat] of coords) {
    const iLon = Math.round(lon * 1e5);
    const iLat = Math.round(lat * 1e5);
    encodeInt(iLon - pLon, out);
    encodeInt(iLat - pLat, out);
    pLon = iLon;
    pLat = iLat;
  }
  return out.join("");
}

export function decodePolyline(str: string): LonLat[] {
  const coords: LonLat[] = [];
  let i = 0;
  let lon = 0;
  let lat = 0;
  const next = (): number => {
    let result = 0;
    let shift = 0;
    let b: number;
    do {
      b = str.charCodeAt(i++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < str.length) {
    lon += next();
    lat += next();
    coords.push([lon / 1e5, lat / 1e5]);
  }
  return coords;
}

type Geometry =
  | { type: "LineString"; coordinates: LonLat[] }
  | { type: "MultiLineString"; coordinates: LonLat[][] };

type PackedGeometry =
  | { type: "LineString"; coordinates: string }
  | { type: "MultiLineString"; coordinates: string[] };

type Feature<G> = { type: "Feature"; properties: unknown; geometry: G };

type LinesArtifactShape<G> = {
  lines: { type: "FeatureCollection"; features: Feature<G>[] };
  [key: string]: unknown;
};

/** Replace every line feature's coordinate arrays with polyline strings. */
export function packLinesArtifact<T extends LinesArtifactShape<Geometry>>(
  artifact: T,
): Omit<T, "lines"> & { lines: LinesArtifactShape<PackedGeometry>["lines"] } {
  const features = artifact.lines.features.map((f) => ({
    ...f,
    geometry:
      f.geometry.type === "LineString"
        ? { type: f.geometry.type, coordinates: encodePolyline(f.geometry.coordinates) }
        : { type: f.geometry.type, coordinates: f.geometry.coordinates.map(encodePolyline) },
  })) as Feature<PackedGeometry>[];
  return { ...artifact, lines: { ...artifact.lines, features } };
}

/** Inverse of packLinesArtifact (key order preserved, so JSON output is identical). */
export function unpackLinesArtifact<T extends LinesArtifactShape<PackedGeometry>>(
  artifact: T,
): Omit<T, "lines"> & { lines: LinesArtifactShape<Geometry>["lines"] } {
  const features = artifact.lines.features.map((f) => ({
    ...f,
    geometry:
      f.geometry.type === "LineString"
        ? { type: f.geometry.type, coordinates: decodePolyline(f.geometry.coordinates) }
        : { type: f.geometry.type, coordinates: f.geometry.coordinates.map(decodePolyline) },
  })) as Feature<Geometry>[];
  return { ...artifact, lines: { ...artifact.lines, features } };
}

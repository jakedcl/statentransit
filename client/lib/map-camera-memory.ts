/** Camera pose saved per history visit so Back can restore the exact view. */
export type CameraPose = {
  lng: number;
  lat: number;
  zoom: number;
  bearing: number;
  pitch: number;
};

const poses = new Map<string, CameraPose>();
let lastHomePose: CameraPose | null = null;

export function cameraVisitKey(visit: number): string {
  return `visit:${visit}`;
}

export function cameraMemoryKey(path: string, search = ""): string {
  const q = search.startsWith("?") ? search.slice(1) : search;
  return q ? `${path}?${q}` : path;
}

export function saveCameraPose(key: string, pose: CameraPose): void {
  poses.set(key, pose);
}

export function readCameraPose(key: string): CameraPose | null {
  return poses.get(key) ?? null;
}

export function saveHomeCameraPose(pose: CameraPose): void {
  lastHomePose = pose;
}

export function readHomeCameraPose(): CameraPose | null {
  return lastHomePose;
}

export function cameraPoseClose(a: CameraPose, b: CameraPose, zoomEps = 0.05): boolean {
  return (
    Math.abs(a.lat - b.lat) < 1e-5 &&
    Math.abs(a.lng - b.lng) < 1e-5 &&
    Math.abs(a.zoom - b.zoom) < zoomEps &&
    Math.abs(a.bearing - b.bearing) < 0.5
  );
}

/** Test helper. */
export function resetCameraMemory(): void {
  poses.clear();
  lastHomePose = null;
}

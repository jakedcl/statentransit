/** Bus markers anchor at true lat/lon; no screen-space fan offsets. */
export const BUS_MARKER_POSITION_OFFSET_PX = { x: 0, y: 0 } as const;

export function busMarkerScreenCenterMatchesProject(
  project: { x: number; y: number },
  markerCenter: { x: number; y: number },
  epsilon = 0.5,
): boolean {
  return (
    Math.abs(markerCenter.x - project.x) <= epsilon &&
    Math.abs(markerCenter.y - project.y) <= epsilon
  );
}
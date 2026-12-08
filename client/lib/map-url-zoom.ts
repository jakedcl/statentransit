/** `?zoom=` override for the network map (used by e2e and shared links). */
export function readNetworkMapUrlZoom(): number | null {
  if (typeof window === "undefined") return null;
  const raw = new URLSearchParams(window.location.search).get("zoom");
  if (raw == null || raw === "") return null;
  const zoom = Number(raw);
  if (!Number.isFinite(zoom)) return null;
  return Math.min(20, Math.max(4, zoom));
}

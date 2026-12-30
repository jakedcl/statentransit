/** Portfolio / iframe “SimBus Lite” showcase (`/?embed=1`). */

export const EMBED_QUERY = "embed";

/** Fixed “design surface” before uniform scale-to-fit (desktop sidebar + map proportions). */
export const EMBED_DESIGN_WIDTH = 1280;
export const EMBED_DESIGN_HEIGHT = 800;

export function isEmbedSearch(search: string): boolean {
  const v = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).get(
    EMBED_QUERY,
  );
  return v === "1" || v === "true" || v === "";
}

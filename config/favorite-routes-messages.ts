/** Map favorites-mode strip when the rider has no saved route stars yet. */
const FAVORITES_MODE_EMPTY_LINES_PARTS = {
  lead: "No favorite lines yet · tap the star on a ",
  nowrap: "route page",
} as const;

export const FAVORITES_MODE_EMPTY_LINES = `${FAVORITES_MODE_EMPTY_LINES_PARTS.lead}${FAVORITES_MODE_EMPTY_LINES_PARTS.nowrap}`;

/** UI segments derived from {@link FAVORITES_MODE_EMPTY_LINES} (nowrap suffix for balanced wraps). */
export function favoritesModeEmptyLinesDisplayParts(): Readonly<
  typeof FAVORITES_MODE_EMPTY_LINES_PARTS
> {
  return FAVORITES_MODE_EMPTY_LINES_PARTS;
}
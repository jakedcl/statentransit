/** Space reserved under the map for the floating filter bar (see `--map-filter-bar-h`). */
export const MAP_FILTER_BAR_LAYOUT_PX = 76;

/** Desktop popover: keep the anchor inside the visible map strip above the sheet. */
export function anchoredLineChoicePosition(
  x: number,
  y: number,
  hostWidth: number,
  hostHeight: number,
  sheetHeightPx: number,
): { left: number; top: number } {
  const sidePad = 130;
  const topPad = 56;
  const bottomPad = sheetHeightPx + MAP_FILTER_BAR_LAYOUT_PX + 96;
  const maxLeft = Math.max(sidePad, hostWidth - sidePad);
  const maxTop = Math.max(topPad, hostHeight - bottomPad);
  return {
    left: Math.min(Math.max(x, sidePad), maxLeft),
    top: Math.min(Math.max(y, topPad), maxTop),
  };
}

export const LINE_CHOICE_MOBILE_MAX_WIDTH_PX = 640;

export function prefersDockedLineChoice(width = window.innerWidth): boolean {
  return width <= LINE_CHOICE_MOBILE_MAX_WIDTH_PX;
}
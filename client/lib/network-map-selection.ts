/**
 * Route to highlight after a line tap. Shared streets return several routes: repeated
 * taps cycle through them, and tapping past the last one (or a lone selected line) clears.
 */
export function nextRouteForLineTap(
  current: string | null,
  tapped: string[],
): string | null {
  const idx = current ? tapped.indexOf(current) : -1;
  if (idx === -1) return tapped[0] ?? null;
  return tapped[idx + 1] ?? null;
}

/** Schedule-derived operating hours beside a route pill (from `/api/routes/:id/layout`). */
export function RouteOperatingHoursCaption({
  caption,
}: {
  caption: string | null | undefined;
}) {
  if (!caption) return null;
  return (
    <p class="route-hours-caption" data-testid="route-operating-hours">
      {caption}
    </p>
  );
}
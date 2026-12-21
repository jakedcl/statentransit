import { Fragment } from "preact";
import type { RouteOperatingHoursSegment } from "../lib/types";

function TimeRanges({ label }: { label: string }) {
  const parts = label.split(" & ");
  return (
    <>
      {parts.map((part, index) => (
        <Fragment key={part}>
          {index > 0 ? <span class="route-hours-caption__amp"> & </span> : null}
          <span class="route-hours-caption__range">{part}</span>
        </Fragment>
      ))}
    </>
  );
}

/** Schedule-derived operating hours beside a route pill (from `/api/routes/:id/layout`). */
export function RouteOperatingHoursCaption({
  caption,
  segments,
}: {
  caption: string | null | undefined;
  segments?: RouteOperatingHoursSegment[] | null;
}) {
  if (!segments?.length && !caption) return null;

  if (segments?.length) {
    return (
      <p class="route-hours-caption" data-testid="route-operating-hours">
        {segments.map((seg, index) => (
          <Fragment key={`${seg.dayLabel}-${seg.timesLabel}`}>
            {index > 0 ? <span class="route-hours-caption__dot"> · </span> : null}
            <span class="route-hours-caption__segment">
              <span class="route-hours-caption__day">{seg.dayLabel}</span>
              <span class="route-hours-caption__dot-inner"> · </span>
              <span class="route-hours-caption__times">
                <TimeRanges label={seg.timesLabel} />
              </span>
            </span>
          </Fragment>
        ))}
      </p>
    );
  }

  return (
    <p class="route-hours-caption" data-testid="route-operating-hours">
      {caption}
    </p>
  );
}
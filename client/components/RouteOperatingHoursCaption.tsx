import { Fragment } from "preact";
import type { RouteOperatingHoursSegment } from "../lib/types";

function SegmentTimes({
  dayLabel,
  timesLabel,
}: {
  dayLabel: string;
  timesLabel: string;
}) {
  const ranges = timesLabel.split(" & ");
  const [firstRange, ...moreRanges] = ranges;
  return (
    <>
      <span class="route-hours-caption__chunk">
        <span class="route-hours-caption__day">{dayLabel}</span>
        <span class="route-hours-caption__dot-inner"> · </span>
        <span class="route-hours-caption__range">{firstRange}</span>
      </span>
      {moreRanges.map((range) => (
        <span class="route-hours-caption__chunk" key={range}>
          <span class="route-hours-caption__amp"> & </span>
          <span class="route-hours-caption__range">{range}</span>
        </span>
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
            <span class="route-hours-caption__segment">
              <SegmentTimes dayLabel={seg.dayLabel} timesLabel={seg.timesLabel} />
              {index < segments.length - 1 ? (
                <span class="route-hours-caption__sep-trail" aria-hidden="true">
                  {" "}
                  ·{" "}
                </span>
              ) : null}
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
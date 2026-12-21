import { Fragment } from "preact";
import type { RouteOperatingHoursSegment } from "../lib/types";

const INNER_DOT = "\u00A0·\u00A0";
const SEGMENT_TRAIL = "\u00A0·";

function SegmentTimes({
  dayLabel,
  timesLabel,
  hasNextSegment,
}: {
  dayLabel: string;
  timesLabel: string;
  hasNextSegment: boolean;
}) {
  const ranges = timesLabel.split(" & ");
  const [firstRange, ...moreRanges] = ranges;

  return (
    <>
      <span class="route-hours-caption__chunk">
        <span class="route-hours-caption__day">{dayLabel}</span>
        <span class="route-hours-caption__dot-inner">{INNER_DOT}</span>
        <span class="route-hours-caption__range">{firstRange}</span>
        {moreRanges.length === 0 && hasNextSegment ? SEGMENT_TRAIL : null}
      </span>
      {moreRanges.map((range, index) => {
        const isLastRange = index === moreRanges.length - 1;
        return (
          <Fragment key={range}>
            {" "}
            <span class="route-hours-caption__chunk">
              <span class="route-hours-caption__amp">&amp; </span>
              <span class="route-hours-caption__range">{range}</span>
              {isLastRange && hasNextSegment ? SEGMENT_TRAIL : null}
            </span>
          </Fragment>
        );
      })}
      {hasNextSegment ? " " : null}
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
            {index > 0 ? " " : null}
            <span class="route-hours-caption__segment">
              <SegmentTimes
                dayLabel={seg.dayLabel}
                timesLabel={seg.timesLabel}
                hasNextSegment={index < segments.length - 1}
              />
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
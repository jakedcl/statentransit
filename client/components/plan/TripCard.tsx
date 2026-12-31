import { vehicleKey } from "@config/arrival-identity";
import { formatDistanceImperial } from "@config/distance-format";
import { meters } from "@planner";
import { useEffect, useState } from "preact/hooks";
import { IconBus, IconWalk } from "../ui/Icons";
import { RoutePill } from "../ui/RoutePill";
import { formatNyTime } from "../../lib/format";
import { stopPageHref } from "../../lib/route-hrefs";
import {
  isoFromMs,
  laterDepartureTimes,
  minutesUntil,
  rideView,
  tripDurationMinutes,
  tripWalkMeters,
  type PlanPoint,
} from "../../lib/plan-trip";
import type { Trip } from "@planner";
import type { VehiclePosition } from "../../lib/types";
import { TimelineBus } from "../RouteStopsList";

function clock(at: number): string {
  return formatNyTime(isoFromMs(at));
}

function minuteLabel(minutes: number): string {
  return minutes === 1 ? "1 min" : `${minutes} min`;
}

function stopLabel(n: number): string {
  return n === 1 ? "1 stop" : `${n} stops`;
}

export function TripCard({
  trip,
  start,
  end,
  selected,
  arrivesFirst,
  vehicles,
  onSelect,
}: {
  trip: Trip;
  start: PlanPoint;
  end: PlanPoint;
  selected: boolean;
  arrivesFirst: boolean;
  vehicles: VehiclePosition[];
  onSelect: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const rides = trip.legs.map((_, index) => rideView(trip, index));
  const ride = rides[0];
  const last = rides[rides.length - 1];
  const walks = tripWalkMeters(start, end, trip);
  const wait = minutesUntil(trip.leave, now);
  const duration = tripDurationMinutes(trip);
  const leaveClock = clock(trip.leave);
  const arriveClock = clock(trip.arrive);
  const later = laterDepartureTimes(trip)
    .map((at) => clock(at).replace(/ [AP]M$/, ""))
    .slice(0, 3);
  const live = ride.live;
  const bodyId = `plan-trip-${trip.id}`;
  const routeLabel = rides.map((leg) => leg.routeShortName).join(" then ");

  return (
    <article
      class={`plan-result${selected ? " plan-result--selected" : ""}`}
      data-trip-id={trip.id}
      aria-label={`${routeLabel} from ${ride.boardStopName} to ${last.alightStopName}`}
    >
      <button
        type="button"
        class="plan-result__hit"
        aria-expanded={selected}
        aria-controls={bodyId}
        onClick={onSelect}
      >
        <span class="plan-result__head">
          <span class="plan-result__head-main">
            <span class="plan-result__pills">
              {trip.legs.map((leg, index) => (
                <span key={`${leg.departure.route.short}-${index}`} class="plan-result__pill-join">
                  {index > 0 ? <span class="plan-result__arrow" aria-hidden="true">→</span> : null}
                  <RoutePill route={leg.departure.route.short} />
                </span>
              ))}
              {arrivesFirst ? (
                <span class="plan-result__first">Arrives first</span>
              ) : null}
            </span>
            <span class="plan-result__arrive">
              {leaveClock} – {arriveClock}
            </span>
            <span class="plan-result__detail">
              {minuteLabel(duration)} · from {ride.boardStopName}
            </span>
          </span>
          {wait === 0 ? (
            <span class="plan-result__now">Now</span>
          ) : wait < 60 ? (
            <span class={`plan-result__departure${live ? " plan-result__departure--live" : ""}`}>
              {live ? <span class="plan-result__live-dot" aria-hidden="true" /> : null}
              <span class="plan-result__mins-big">{wait}</span>
              <span class="plan-result__detail">min</span>
            </span>
          ) : (
            <span class="plan-result__departure">
              <span class="plan-result__detail">{leaveClock}</span>
            </span>
          )}
        </span>
      </button>

      {selected ? (
        <div id={bodyId} class="plan-result__body">
          <div class="plan-result__steps">
            <div class="plan-result__step">
              <IconWalk class="plan-result__step-icon" />
              <span>
                <span class="plan-result__stop">
                  Walk {minuteLabel(trip.walkTo)} to{" "}
                  <a href={stopPageHref(ride.boardStopId)}>{ride.boardStopName}</a>
                </span>
                <span class="plan-result__detail">{formatDistanceImperial(walks.toBoard)}</span>
              </span>
            </div>
            {rides.map((leg, index) => {
              const stops = Math.max(0, leg.pathStopIds.length - 1);
              const next = rides[index + 1];
              const changeMeters = next
                ? meters(
                    { lat: leg.alightLat, lon: leg.alightLon },
                    { lat: next.boardLat, lon: next.boardLon },
                  )
                : 0;
              return (
                <div key={`${leg.routeShortName}-${leg.boardStopId}-${index}`}>
                  <div class="plan-result__step">
                    <IconBus class="plan-result__step-icon" />
                    <span>
                      <span class="plan-result__stop">
                        <RoutePill route={leg.routeShortName} /> {clock(leg.departAt)} toward{" "}
                        {leg.headsign ?? leg.alightStopName}
                      </span>
                      <span class="plan-result__detail">
                        <span>{leg.live ? "Live" : "Scheduled"}</span>
                        {stops ? ` · ${stopLabel(stops)}` : ""}
                      </span>
                    </span>
                  </div>
                  {index === 0 && vehicles.length > 0 ? (
                    <ul class="plan-result__buses route-stops__buses" aria-label="Buses approaching your stop">
                      {vehicles.map((vehicle) => (
                        <TimelineBus
                          key={vehicleKey(vehicle) || undefined}
                          vehicle={vehicle}
                          selected={false}
                        />
                      ))}
                    </ul>
                  ) : null}
                  <div class="plan-result__step">
                    <IconBus class="plan-result__step-icon" />
                    <span>
                      <span class="plan-result__stop">
                        Get off at{" "}
                        <a href={stopPageHref(leg.alightStopId)}>{leg.alightStopName}</a>
                        {`, ${clock(leg.arriveAt)}`}
                      </span>
                    </span>
                  </div>
                  {next ? (
                    <div class="plan-result__step">
                      <IconWalk class="plan-result__step-icon" />
                      <span>
                        <span class="plan-result__stop">
                          Change: walk {minuteLabel(trip.transferWalk)} to{" "}
                          <a href={stopPageHref(next.boardStopId)}>{next.boardStopName}</a>
                        </span>
                        <span class="plan-result__detail">{formatDistanceImperial(changeMeters)}</span>
                      </span>
                    </div>
                  ) : null}
                </div>
              );
            })}
            <div class="plan-result__step">
              <IconWalk class="plan-result__step-icon" />
              <span class="plan-result__detail">
                Walk {minuteLabel(trip.walkFrom)} · {formatDistanceImperial(walks.fromAlight)} to
                destination
              </span>
            </div>
          </div>
          {later.length > 0 ? (
            <p class="plan-result__footer">Later: {later.join(", ")}</p>
          ) : live ? (
            <p class="plan-result__footer plan-result__footer--live">Live</p>
          ) : (
            <p class="plan-result__footer">Scheduled</p>
          )}
        </div>
      ) : live ? (
        <p class="plan-result__footer plan-result__footer--live">Live</p>
      ) : null}
    </article>
  );
}

export function TripCardSkeleton() {
  return (
    <div class="plan-result-skeleton" aria-hidden="true">
      <div class="plan-result__hit plan-result__hit--skeleton">
        <span class="plan-result__head">
          <span class="plan-result__head-main">
            <span class="plan-result__placeholder plan-result__placeholder--badge" />
            <span class="plan-result__placeholder plan-result__placeholder--title" />
          </span>
          <span class="plan-result__placeholder plan-result__placeholder--wait" />
        </span>
        <span class="plan-result__steps">
          {[0, 1, 2].map((step) => (
            <span class="plan-result__step" key={step}>
              <span class="plan-result__placeholder plan-result__placeholder--icon" />
              <span>
                {step < 2 ? <span class="plan-result__placeholder plan-result__placeholder--title" /> : null}
                <span class="plan-result__placeholder plan-result__placeholder--detail" />
              </span>
            </span>
          ))}
        </span>
        <span class="plan-result__footer">
          <span class="plan-result__placeholder plan-result__placeholder--detail" />
        </span>
      </div>
    </div>
  );
}

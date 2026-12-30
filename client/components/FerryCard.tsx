import { useContext } from "preact/hooks";
import { getAgency } from "@config/agencies";
import {
  NYCFERRY_AGENCY_ID,
  SIFERRY_AGENCY_ID,
  SIFERRY_CROSSING_MINUTES,
  ferryLandingByStopId,
  ferryRouteName,
  siferryTerminalByStopId,
  type FerryLanding,
} from "@config/multimodal-hubs";
import { formatNyTime } from "../lib/format";
import { stopPageHref } from "../lib/route-hrefs";
import {
  ferryDepartureStatus,
  ferryMinutesAway,
  type FerryDeparture,
} from "../lib/ferry-schedule";
import { ScheduleClock } from "../lib/schedule-clock";
import { ArrivalTime } from "./ui/ArrivalTime";
import { AlertBanner } from "./AlertBanner";
import type { ServiceAlert } from "../lib/types";

function destName(stopId: string, headsign?: string | null): string {
  return (
    ferryLandingByStopId(stopId)?.shortName ??
    headsign?.trim() ??
    "the next landing"
  );
}

function agencyLabel(agencyId: string): string {
  return getAgency(agencyId).shortName;
}

function fareNote(agencyId: string): string {
  return getAgency(agencyId).defaultFareNote ?? "";
}

function statusLabel(departures: readonly FerryDeparture[]): string {
  return departures.some((row) => ferryDepartureStatus(row) === "live")
    ? "Live"
    : "Scheduled";
}

function FerryTimes({
  departures,
  now,
}: {
  departures: readonly FerryDeparture[];
  now: Date;
}) {
  if (departures.length === 0) {
    return <p class="state-block__msg">No more boats on the schedule right now.</p>;
  }
  return (
    <ul class="stop-card__rows ferry-card__times">
      {departures.map((row) => {
        const live = ferryDepartureStatus(row) === "live";
        return (
          <li
            key={`${row.tripId}-${row.departureTime}`}
            class={`arrival-row ferry-card__row${live ? "" : " arrival-row--scheduled"}`}
          >
            <ArrivalTime minutes={ferryMinutesAway(row.departureTime, now)} />
            <span class="arrival-row__dest">
              To {destName(row.destinationStopId, row.headsign)}
              {" · "}
              <span class="arrival-scheduled__time">{formatNyTime(row.departureTime)}</span>
              {" · "}
              <span class={live ? "ferry-card__live" : "ferry-card__scheduled"}>
                {live ? "Live" : "Scheduled"}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Compact nearby row: next boats at the landing by the rider. */
export function FerryNearbyCard({
  terminal,
  departures,
  loading,
}: {
  terminal: FerryLanding;
  departures: readonly FerryDeparture[];
  loading: boolean;
}) {
  const clock = useContext(ScheduleClock);
  const now = clock ?? new Date();
  const dest =
    terminal.destinationStopId != null
      ? destName(terminal.destinationStopId)
      : departures[0]
        ? destName(departures[0].destinationStopId, departures[0].headsign)
        : "the next landing";
  const fare = fareNote(terminal.agencyId);
  const status = loading && departures.length === 0 ? "Scheduled" : statusLabel(departures);
  return (
    <section
      class="stop-card stop-card--arrivals ferry-card"
      aria-label={`${terminal.name} ferry`}
      aria-busy={loading}
    >
      <a
        class="stop-card__overlay"
        href={stopPageHref(terminal.stopId)}
        aria-label={`${terminal.name}, ${agencyLabel(terminal.agencyId)}`}
      />
      <header class="stop-card__head">
        <div class="stop-card__titles">
          <h2 class="stop-card__title">
            <a href={stopPageHref(terminal.stopId)} class="stop-card__title-link">
              {terminal.name}
            </a>
          </h2>
          <p class="stop-card__meta">
            <span class="stop-card__direction">
              {agencyLabel(terminal.agencyId)}
              {terminal.agencyId === SIFERRY_AGENCY_ID ? ` to ${dest}` : ""}
            </span>
            <span class="stop-card__distance">
              {" · "}
              {status}
              {fare ? ` · ${fare}` : ""}
            </span>
          </p>
        </div>
      </header>
      {loading && departures.length === 0 ? (
        <ul class="arrivals-skeleton" aria-hidden="true">
          <li />
          <li />
        </ul>
      ) : (
        <FerryTimes departures={departures} now={now} />
      )}
    </section>
  );
}

/** Landing sheet: boats leaving this dock. SI Ferry also shows the other terminal. */
export function FerryTerminalCard({
  terminal,
  fromHere,
  fromOther,
  loading,
  error,
  alerts = [],
}: {
  terminal: FerryLanding;
  fromHere: readonly FerryDeparture[];
  fromOther?: readonly FerryDeparture[];
  loading: boolean;
  error: boolean;
  alerts?: readonly ServiceAlert[];
}) {
  const clock = useContext(ScheduleClock);
  const now = clock ?? new Date();
  const other =
    terminal.agencyId === SIFERRY_AGENCY_ID && terminal.destinationStopId
      ? siferryTerminalByStopId(terminal.destinationStopId)
      : null;
  const fare = fareNote(terminal.agencyId);
  const status = statusLabel([...fromHere, ...(fromOther ?? [])]);
  return (
    <section class="stop-card stop-card--arrivals stop-card--detail ferry-card" aria-busy={loading}>
      <p class="stop-card__meta">
        <span class="stop-card__direction">
          {status}
          {fare ? ` · ${fare}` : ""}
        </span>
        {terminal.agencyId === SIFERRY_AGENCY_ID ? (
          <span class="stop-card__distance">
            {" · "}
            About {SIFERRY_CROSSING_MINUTES} min crossing
          </span>
        ) : (
          <span class="stop-card__distance">
            {" · "}
            {agencyLabel(terminal.agencyId)}
          </span>
        )}
      </p>
      {alerts.length ? <AlertBanner alerts={[...alerts]} /> : null}
      {error && fromHere.length === 0 && (fromOther?.length ?? 0) === 0 ? (
        <p class="state-block__msg">Ferry times didn’t load.</p>
      ) : null}
      {loading && fromHere.length === 0 ? (
        <ul class="arrivals-skeleton" aria-hidden="true">
          <li />
          <li />
          <li />
        </ul>
      ) : terminal.agencyId === NYCFERRY_AGENCY_ID ? (
        <>
          <h2 class="section-title">Next boats</h2>
          <FerryTimes departures={fromHere} now={now} />
        </>
      ) : (
        <>
          <h2 class="section-title">To {destName(terminal.destinationStopId ?? "")}</h2>
          <FerryTimes departures={fromHere} now={now} />
          {other ? (
            <>
              <h2 class="section-title">To {terminal.shortName}</h2>
              <FerryTimes departures={fromOther ?? []} now={now} />
            </>
          ) : null}
        </>
      )}
    </section>
  );
}

export function ferryRouteCaption(routeId: string | null | undefined): string {
  return ferryRouteName(routeId);
}

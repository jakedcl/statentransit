import { useContext } from "preact/hooks";
import {
  SIFERRY_CROSSING_MINUTES,
  siferryTerminalByStopId,
  type FerryTerminal,
} from "@config/multimodal-hubs";
import { formatNyTime } from "../lib/format";
import { stopPageHref } from "../lib/route-hrefs";
import { siferryMinutesAway, type SiferryDeparture } from "../lib/siferry";
import { ScheduleClock } from "../lib/schedule-clock";
import { ArrivalTime } from "./ui/ArrivalTime";

function destName(stopId: string): string {
  return siferryTerminalByStopId(stopId)?.shortName ?? "the other terminal";
}

function FerryTimes({
  departures,
  now,
}: {
  departures: readonly SiferryDeparture[];
  now: Date;
}) {
  if (departures.length === 0) {
    return <p class="state-block__msg">No more boats on the schedule right now.</p>;
  }
  return (
    <ul class="stop-card__rows ferry-card__times">
      {departures.map((row) => (
        <li key={row.tripId} class="arrival-row arrival-row--scheduled ferry-card__row">
          <ArrivalTime minutes={siferryMinutesAway(row.departureTime, now)} />
          <span class="arrival-row__dest">
            To {destName(row.destinationStopId)}
            {" · "}
            <span class="arrival-scheduled__time">{formatNyTime(row.departureTime)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Compact nearby row: next boats at the terminal by the rider. */
export function FerryNearbyCard({
  terminal,
  departures,
  loading,
}: {
  terminal: FerryTerminal;
  departures: readonly SiferryDeparture[];
  loading: boolean;
}) {
  const clock = useContext(ScheduleClock);
  const now = clock ?? new Date();
  const dest = destName(terminal.destinationStopId);
  return (
    <section
      class="stop-card stop-card--arrivals ferry-card"
      aria-label={`${terminal.name} ferry`}
      aria-busy={loading}
    >
      <a
        class="stop-card__overlay"
        href={stopPageHref(terminal.stopId)}
        aria-label={`${terminal.name}, ferry to ${dest}`}
      />
      <header class="stop-card__head">
        <div class="stop-card__titles">
          <h2 class="stop-card__title">
            <a href={stopPageHref(terminal.stopId)} class="stop-card__title-link">
              {terminal.name}
            </a>
          </h2>
          <p class="stop-card__meta">
            <span class="stop-card__direction">SI Ferry to {dest}</span>
            <span class="stop-card__distance">
              {" · "}
              Scheduled · Free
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

/** Terminal sheet: boats leaving this dock and boats leaving the other dock. */
export function FerryTerminalCard({
  terminal,
  fromHere,
  fromOther,
  loading,
  error,
}: {
  terminal: FerryTerminal;
  fromHere: readonly SiferryDeparture[];
  fromOther: readonly SiferryDeparture[];
  loading: boolean;
  error: boolean;
}) {
  const clock = useContext(ScheduleClock);
  const now = clock ?? new Date();
  const other = siferryTerminalByStopId(terminal.destinationStopId);
  return (
    <section class="stop-card stop-card--arrivals stop-card--detail ferry-card" aria-busy={loading}>
      <p class="stop-card__meta">
        <span class="stop-card__direction">Scheduled · Free</span>
        <span class="stop-card__distance">
          {" · "}
          About {SIFERRY_CROSSING_MINUTES} min crossing
        </span>
      </p>
      {error && fromHere.length === 0 && fromOther.length === 0 ? (
        <p class="state-block__msg">Ferry times didn’t load.</p>
      ) : null}
      {loading && fromHere.length === 0 ? (
        <ul class="arrivals-skeleton" aria-hidden="true">
          <li />
          <li />
          <li />
        </ul>
      ) : (
        <>
          <h2 class="section-title">To {destName(terminal.destinationStopId)}</h2>
          <FerryTimes departures={fromHere} now={now} />
          {other ? (
            <>
              <h2 class="section-title">To {terminal.shortName}</h2>
              <FerryTimes departures={fromOther} now={now} />
            </>
          ) : null}
        </>
      )}
    </section>
  );
}

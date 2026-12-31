import type { ComponentChildren } from "preact";
import { useEffect } from "preact/hooks";
import {
  ETA_PEAK_HOURS,
  HOLIDAY_RELATIVE,
  MODEL_METHODS,
  SI_HOUR_EXTRAS,
  SI_ROUTE_EXTRAS,
  SKETCH_DIRECTION_ROWS,
  SNOW_DAYS,
} from "./casestudy-data";

const HOUR_BAR_SCALE = 6;
const MODEL_MAE_MAX = 10.05;

function formatSigned(n: number, digits = 2): string {
  const abs = Math.abs(n).toFixed(digits);
  if (n > 0) return `+${abs}`;
  if (n < 0) return `−${abs}`;
  return "0";
}

function BigStat({
  value,
  label,
  tone = "default",
}: {
  value: string;
  label: string;
  tone?: "default" | "live" | "danger" | "accent";
}) {
  return (
    <CsBox class={`cs-stat cs-stat--${tone}`}>
      <p class="cs-stat__value">{value}</p>
      <p class="cs-stat__label">{label}</p>
    </CsBox>
  );
}

function MaeDuel({
  title,
  aLabel,
  aValue,
  bLabel,
  bValue,
  bWins,
  caption,
}: {
  title: string;
  aLabel: string;
  aValue: string;
  bLabel: string;
  bValue: string;
  bWins: boolean;
  caption?: string;
}) {
  const aNum = parseFloat(aValue);
  const bNum = parseFloat(bValue);
  const max = Math.max(aNum, bNum, 0.01);
  return (
    <CsBox class="cs-duel">
      <p class="cs-duel__title">{title}</p>
      <CsBox class="cs-duel__row">
        <span class="cs-duel__name">{aLabel}</span>
        <CsBox class="cs-duel__track" aria-hidden="true">
          <span class="cs-duel__fill cs-duel__fill--a" style={{ width: `${(aNum / max) * 100}%` }} />
        </CsBox>
        <span class="cs-duel__num">{aValue}</span>
      </CsBox>
      <CsBox class="cs-duel__row">
        <span class="cs-duel__name">{bLabel}</span>
        <CsBox class="cs-duel__track" aria-hidden="true">
          <span
            class={`cs-duel__fill ${bWins ? "cs-duel__fill--win" : "cs-duel__fill--b"}`}
            style={{ width: `${(bNum / max) * 100}%` }}
          />
        </CsBox>
        <span class={`cs-duel__num ${bWins ? "cs-duel__num--win" : ""}`}>{bValue}</span>
      </CsBox>
      {caption ? <p class="cs-duel__caption">{caption}</p> : null}
    </CsBox>
  );
}

function Chip({ children, tone = "muted" }: { children: ComponentChildren; tone?: "muted" | "live" | "danger" | "warn" }) {
  return <span class={`cs-chip cs-chip--${tone}`}>{children}</span>;
}

function HourBar({ hour, min }: { hour: string; min: number }) {
  const pct = Math.min(100, (Math.abs(min) / HOUR_BAR_SCALE) * 50);
  return (
    <CsBox class="cs-bar-row">
      <span class="cs-bar-row__label">{hour}</span>
      <CsBox class="cs-bar-row__track" aria-hidden="true">
        {min >= 0 ? (
          <span class="cs-bar-row__fill cs-bar-row__fill--pos" style={{ width: `${pct}%` }} />
        ) : (
          <span class="cs-bar-row__fill cs-bar-row__fill--neg" style={{ width: `${pct}%` }} />
        )}
      </CsBox>
      <span class="cs-bar-row__value">{formatSigned(min)}</span>
    </CsBox>
  );
}

function HolidayRelBar({ day, rel, excessDelta }: { day: string; rel: number; excessDelta: number }) {
  const pct = Math.min(100, Math.max(0, rel * 100));
  const faster = rel < 1;
  return (
    <CsBox class="cs-holiday-row">
      <span class="cs-holiday-row__day">{day}</span>
      <CsBox class="cs-holiday-row__track" aria-hidden="true">
        <span
          class={`cs-holiday-row__fill ${faster ? "cs-holiday-row__fill--fast" : "cs-holiday-row__fill--slow"}`}
          style={{ width: `${pct}%` }}
        />
      </CsBox>
      <span class="cs-holiday-row__meta">
        <span class="cs-holiday-row__rel">{rel.toFixed(3)}</span>
        <span class="cs-holiday-row__delta">{formatSigned(excessDelta, 1)}</span>
      </span>
    </CsBox>
  );
}

function ModelBars() {
  return (
    <CsBox class="cs-model-bars" aria-label="Holiday model median absolute error comparison">
      {MODEL_METHODS.map((m) => (
        <CsBox class="cs-model-bar" key={m.label}>
          <span class={`cs-model-bar__label ${m.best ? "cs-model-bar__label--best" : ""}`}>{m.label}</span>
          <CsBox class="cs-model-bar__track" aria-hidden="true">
            <span
              class={`cs-model-bar__fill ${m.best ? "cs-model-bar__fill--best" : ""}`}
              style={{ width: `${(m.mae / MODEL_MAE_MAX) * 100}%` }}
            />
          </CsBox>
          <CsBox class={`cs-model-bar__metrics ${m.best ? "cs-model-bar__metrics--best" : ""}`}>
            <span class="cs-model-bar__mae">{m.mae.toFixed(2)} min MAE</span>
            <span class="cs-model-bar__within">{m.within5}% within 5 min</span>
          </CsBox>
        </CsBox>
      ))}
    </CsBox>
  );
}

/** Visual bus-history case study at /casestudy (direct URL only; no app chrome). */
export function CaseStudyView() {
  useEffect(() => {
    document.documentElement.classList.add("casestudy-doc");
    const prevTitle = document.title;
    document.title = "Bus history research · SimBus";
    let robots = document.querySelector('meta[name="robots"][data-casestudy]');
    if (!robots) {
      robots = document.createElement("meta");
      robots.setAttribute("name", "robots");
      robots.setAttribute("content", "noindex");
      robots.setAttribute("data-casestudy", "1");
      document.head.appendChild(robots);
    }
    return () => {
      document.documentElement.classList.remove("casestudy-doc");
      document.title = prevTitle;
      robots?.remove();
    };
  }, []);

  return (
    <main class="cs-page" id="main" tabindex={-1}>
      <header class="cs-hero">
        <p class="cs-eyebrow">Research case study</p>
        <h1 class="cs-title">SIM bus history at a glance</h1>
        <p class="cs-lead">December 2026 archive work — nothing here ships in SimBus yet.</p>
        <p class="cs-lead">
          Live SimBus is the rider app. It shows SIM buses from MTA Bus Time, Staten Island
          Ferry times from the NYC DOT schedule, and NYC Ferry times from NYC Ferry /
          Connexionz. NYC Ferry is live when that feed has a trip update; otherwise the card
          shows the scheduled time. These notes stay about the bus-history archive.
        </p>
        <CsBox class="cs-stat-grid">
          <BigStat value="103.5M" label="SIM rows in archive" tone="accent" />
          <BigStat value="1,328" label="Daily files" />
          <BigStat value="456,968" label="Stop passages (Dec sample)" />
          <BigStat value="1" label="ML experiment (LightGBM)" tone="live" />
        </CsBox>
        <CsBox class="cs-chip-row">
          <Chip tone="warn">Not in live app</Chip>
          <Chip>Cornell archive · CC BY-NC 4.0</Chip>
          <Chip>Dir 0 → Manhattan · Dir 1 → Staten Island</Chip>
        </CsBox>
      </header>

      <section class="cs-panel" aria-labelledby="cs-q">
        <h2 id="cs-q" class="cs-panel__title">
          Starting question
        </h2>
        <CsBox class="cs-quote">
          <p class="cs-quote__text">
            Do not build SimBus&apos;s own recorder just to attach passenger counts.
          </p>
          <p class="cs-quote__sub">Use the Cornell Tech Bus Observatory archive instead.</p>
        </CsBox>
        <CsBox class="cs-stat-grid cs-stat-grid--2">
          <BigStat value="0" label="Historical runs stored in SimBus" />
          <BigStat
            value="Now"
            label="Planner only plans from now — it cannot pick a future day and time"
          />
        </CsBox>
      </section>

      <section class="cs-panel" aria-labelledby="cs-data">
        <h2 id="cs-data" class="cs-panel__title">
          Data
        </h2>
        <code class="cs-path">
          busobservatory-lake/
          <wbr />
          feeds/
          <wbr />
          nyct_mta_bus_gtfsrt/
        </code>
        <CsBox class="cs-stat-grid cs-stat-grid--3">
          <BigStat value="2023–2026" label="Apr 28, 2023 – Dec 27, 2026" />
          <BigStat value="1,327" label="Service days" />
          <BigStat value="100%" label="Trip-id match (most days)" tone="live" />
        </CsBox>
        <details class="cs-details">
          <summary>Method & gaps (short)</summary>
          <ul class="cs-details__list">
            <li>Passage = midpoint when next stop advances; ~1 min snapshots.</li>
            <li>Gap: Jan 11–22, 2025 (MLK 2025 missing).</li>
            <li>Partial days: Dec 27, 2026; Apr 27, 2023.</li>
            <li>No schedule match Mar–Aug 2024; Jul–Aug 2025; P6 snow days.</li>
          </ul>
        </details>
      </section>

      <section class="cs-panel" aria-labelledby="cs-eta">
        <h2 id="cs-eta" class="cs-panel__title">
          December ETA sample
        </h2>
        <Chip tone="muted">Ordinary statistics — no model trained</Chip>
        <MaeDuel
          title="Rider trips held out (≥10 min scheduled) — median absolute error (min)"
          aLabel="Timetable"
          aValue="3.28"
          bLabel="Historical median"
          bValue="2.97"
          bWins
          caption="51.2% within 3 min (history) vs 47.0% (schedule). History closer on 56.2% of pairs."
        />
        <CsBox class="cs-chip-row">
          <Chip tone="live">Weekday afternoons: history wins</Chip>
          <Chip tone="danger">Sat Dec 26: history worse (3.32 → 3.89 MAE)</Chip>
          <Chip>Morning peak: history worse at 7–8 AM</Chip>
        </CsBox>
        <h3 class="cs-subhead">Peak hours (MAE min)</h3>
        {ETA_PEAK_HOURS.map((h) => (
          <MaeDuel
            key={h.label}
            title={h.label}
            aLabel="Timetable"
            aValue={h.sched.toFixed(2)}
            bLabel="History"
            bValue={h.hist.toFixed(2)}
            bWins={!h.worse && h.hist < h.sched}
          />
        ))}
      </section>

      <section class="cs-panel" aria-labelledby="cs-sketch">
        <h2 id="cs-sketch" class="cs-panel__title">
          Schedule report sketch
        </h2>
        <div class="cs-sketch-banner" role="note">
          Sketch only — not on the site
        </div>
        <CsBox class="cs-stat-grid cs-stat-grid--2">
          <BigStat value="+1.7" label="Typical extra min toward SI" tone="danger" />
          <BigStat value="62%" label="Later stop &gt;5 min late (toward SI)" tone="danger" />
        </CsBox>
        <div class="cs-direction-breakdown">
          <table class="cs-table cs-table--direction-desktop">
            <thead>
              <tr>
                <th scope="col">Direction</th>
                <th scope="col">Trips</th>
                <th scope="col">Median extra</th>
                <th scope="col">&gt;3 min slow</th>
                <th scope="col">Later-stop lateness</th>
                <th scope="col">&gt;5 min late</th>
              </tr>
            </thead>
            <tbody>
              {SKETCH_DIRECTION_ROWS.map((row) => (
                <tr key={row.direction}>
                  <td>{row.direction}</td>
                  <td class="num">{row.trips}</td>
                  <td class="num">{row.medianExtra}</td>
                  <td class="num">{row.slowOver3}</td>
                  <td class="num">{row.laterStopLateness}</td>
                  <td class="num">{row.lateOver5}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div class="cs-direction-cards" aria-label="Direction breakdown from schedule report sketch">
            {SKETCH_DIRECTION_ROWS.map((row) => (
              <article class="cs-direction-card" key={row.direction}>
                <h4 class="cs-direction-card__title">{row.short}</h4>
                <dl class="cs-direction-card__stats">
                  <div>
                    <dt>Trips</dt>
                    <dd>{row.trips}</dd>
                  </div>
                  <div>
                    <dt>Median extra</dt>
                    <dd>{row.medianExtra}</dd>
                  </div>
                  <div>
                    <dt>&gt;3 min slow</dt>
                    <dd>{row.slowOver3}</dd>
                  </div>
                  <div>
                    <dt>Later-stop lateness</dt>
                    <dd>{row.laterStopLateness}</dd>
                  </div>
                  <div>
                    <dt>&gt;5 min late</dt>
                    <dd>{row.lateOver5}</dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        </div>
        <h3 class="cs-subhead">Extra min by hour · toward Staten Island</h3>
        <CsBox class="cs-bar-chart" aria-label="Median extra minutes by hour toward Staten Island">
          {SI_HOUR_EXTRAS.map((row) => (
            <HourBar key={row.hour} hour={row.hour} min={row.min} />
          ))}
        </CsBox>
        <h3 class="cs-subhead">Routes toward Staten Island</h3>
        <div class="cs-route-list">
          {SI_ROUTE_EXTRAS.map((row) => (
            <CsBox class="cs-route-row" key={row.route}>
              <span class="cs-route-row__pill">{row.route}</span>
              <span class="cs-route-row__meta">{row.trips} trips</span>
              <span class="cs-route-row__value">{formatSigned(row.min, 1)} min</span>
            </CsBox>
          ))}
        </div>
      </section>

      <section class="cs-panel" aria-labelledby="cs-holiday">
        <h2 id="cs-holiday" class="cs-panel__title">
          Holidays
        </h2>
        <p class="cs-panel__one-liner">Faster than ordinary days — not gridlock. 1.00 = typical trip time.</p>
        <CsBox class="cs-holiday-chart" aria-label="Relative trip time by holiday">
          <p class="cs-holiday-chart__legend">
            Each bar is trip time versus a typical day (1.00 = typical). A shorter bar means a faster
            trip. The number on the right is average minutes above or below the schedule that day.
          </p>
          {HOLIDAY_RELATIVE.map((row) => (
            <HolidayRelBar key={row.day} day={row.day} rel={row.rel} excessDelta={row.excessDelta} />
          ))}
        </CsBox>
        <CsBox class="cs-chip-row">
          <Chip tone="live">Christmas 2026: 76.5 min observed vs 82.1 scheduled</Chip>
          <Chip>Halloween only ordinary holiday (+1.0 min)</Chip>
        </CsBox>
      </section>

      <section class="cs-panel" aria-labelledby="cs-gridlock">
        <h2 id="cs-gridlock" class="cs-panel__title">
          Gridlock & seasons
        </h2>
        <p class="cs-panel__one-liner">Worst days follow snowstorms, not holidays.</p>
        <CsBox class="cs-stat-grid cs-stat-grid--3">
          {SNOW_DAYS.map((d) => (
            <BigStat key={d.label} value={d.value} label={`${d.label} · ${d.sub}`} tone="danger" />
          ))}
        </CsBox>
        <CsBox class="cs-quote cs-quote--compact">
          <p class="cs-quote__text">
            Jan 29, 2026: end-to-end excess vs schedule <strong>20.0 min</strong>,{" "}
            <strong>18.9 min</strong> worse than nearby days.
          </p>
          <p class="cs-quote__sub">Manhattan trip median 107.2 min observed vs 71.9 scheduled that day.</p>
        </CsBox>
        <CsBox class="cs-stat-grid cs-stat-grid--2">
          <BigStat value="0.93–0.95" label="August relative trip time (fastest)" tone="live" />
          <BigStat value="1.02–1.07" label="Sep–Dec ordinary weekdays" />
        </CsBox>
      </section>

      <section class="cs-panel" aria-labelledby="cs-model">
        <h2 id="cs-model" class="cs-panel__title">
          One ML experiment
        </h2>
        <CsBox class="cs-stat-grid cs-stat-grid--3">
          <BigStat value="643,348" label="Trips trained (before 2026)" />
          <BigStat value="15" label="Holiday days held out in 2026" />
          <BigStat value="~77" label="Minutes per end-to-end trip" />
        </CsBox>
        <ModelBars />
        <CsBox class="cs-chip-row">
          <Chip tone="live">Holiday flag: 4.84 vs 8.35 MAE without it</Chip>
          <Chip>Beat timetable 12 of 14 test days</Chip>
          <Chip tone="danger">Not served in product</Chip>
        </CsBox>
      </section>

      <section class="cs-panel cs-panel--ai" aria-labelledby="cs-ai">
        <h2 id="cs-ai" class="cs-panel__title">
          AI — honest read
        </h2>
        <CsBox class="cs-verdict">
          <p class="cs-verdict__headline">Data case study + one real ML test</p>
          <p class="cs-verdict__sub">Not an AI feature in SimBus yet.</p>
        </CsBox>
        <CsBox class="cs-verdict-grid">
          <CsBox class="cs-verdict-card">
            <p class="cs-verdict-card__title">Plain statistics</p>
            <p class="cs-verdict-card__body">December ETA + schedule sketch (medians &amp; %).</p>
          </CsBox>
          <CsBox class="cs-verdict-card">
            <p class="cs-verdict-card__title">One learned model</p>
            <p class="cs-verdict-card__body">LightGBM on 2026 holidays — held-out days only.</p>
          </CsBox>
          <CsBox class="cs-verdict-card cs-verdict-card--emph">
            <p class="cs-verdict-card__title">Not shipped</p>
            <p class="cs-verdict-card__body">No model in planner or arrivals. Coding assistants helped the research.</p>
          </CsBox>
        </CsBox>
      </section>

      <footer class="cs-footer">
        <p>Cornell Tech Bus Observatory (CC BY-NC 4.0) · MTA SI GTFS · Research Dec 27–28, 2026.</p>
        <p>
          Live SimBus also shows the Staten Island Ferry and NYC Ferry. This page does not
          change the map, arrivals, or planner. No link from the rest of this site.
        </p>
      </footer>
    </main>
  );
}

function CsBox({ class: className, children }: { class?: string; children?: ComponentChildren }) {
  return <div class={className}>{children}</div>;
}
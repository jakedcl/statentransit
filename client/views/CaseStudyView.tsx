import { useEffect } from "preact/hooks";

const SI_HOUR_EXTRAS: Array<{ hour: string; min: number }> = [
  { hour: "11 AM", min: 0.83 },
  { hour: "12 PM", min: 0.72 },
  { hour: "1 PM", min: 3.03 },
  { hour: "2 PM", min: 4.6 },
  { hour: "3 PM", min: 5.1 },
  { hour: "4 PM", min: 5.57 },
  { hour: "5 PM", min: 2.9 },
  { hour: "6 PM", min: 0.07 },
  { hour: "7 PM", min: -0.36 },
  { hour: "8 PM", min: 1.02 },
  { hour: "9 PM", min: 0.89 },
];

const SI_ROUTE_EXTRAS: Array<{ route: string; trips: number; min: number }> = [
  { route: "SIM34", trips: 20, min: 8.3 },
  { route: "SIM3", trips: 15, min: 6.8 },
  { route: "SIM30", trips: 15, min: 5.3 },
  { route: "SIM4", trips: 21, min: 4.1 },
  { route: "SIM2", trips: 23, min: 3.9 },
  { route: "SIM8", trips: 33, min: 3.4 },
  { route: "SIM1", trips: 41, min: 2.8 },
  { route: "SIM10", trips: 35, min: 2.4 },
  { route: "SIM1C", trips: 65, min: 0.5 },
  { route: "SIM7", trips: 20, min: 0.1 },
];

const SKETCH_DIRECTION_ROWS = [
  {
    direction: "Toward Staten Island (dir 1)",
    trips: "1,680",
    medianExtra: "+1.70 min",
    slowOver3: "41.0%",
    laterStopLateness: "8.31 min",
    lateOver5: "62.4%",
  },
  {
    direction: "Toward Manhattan (dir 0)",
    trips: "1,742",
    medianExtra: "−0.64 min",
    slowOver3: "21.2%",
    laterStopLateness: "−0.31 min",
    lateOver5: "22.4%",
  },
] as const;

const HOLIDAY_RELATIVE: Array<{ day: string; rel: number; excessDelta: number }> = [
  { day: "Day after Thanksgiving", rel: 0.797, excessDelta: -12.4 },
  { day: "Presidents Day", rel: 0.837, excessDelta: -8.9 },
  { day: "MLK Day", rel: 0.846, excessDelta: -10.4 },
  { day: "New Year's Eve", rel: 0.847, excessDelta: -8.7 },
  { day: "Christmas Eve", rel: 0.849, excessDelta: -9.1 },
  { day: "July 4", rel: 0.857, excessDelta: -10.7 },
  { day: "Dec 26", rel: 0.873, excessDelta: -8.5 },
  { day: "Juneteenth", rel: 0.875, excessDelta: -5.4 },
  { day: "Labor Day", rel: 0.881, excessDelta: -10.1 },
  { day: "Christmas", rel: 0.89, excessDelta: -9.2 },
  { day: "Thanksgiving", rel: 0.894, excessDelta: -4.7 },
  { day: "New Year's Day", rel: 0.897, excessDelta: -8.3 },
  { day: "Memorial Day", rel: 0.927, excessDelta: -6.3 },
  { day: "Wednesday before Thanksgiving", rel: 0.949, excessDelta: -3.8 },
  { day: "Halloween", rel: 0.994, excessDelta: 1.0 },
];

const BAR_SCALE = 6;

function formatSigned(n: number, digits = 2): string {
  const abs = Math.abs(n).toFixed(digits);
  if (n > 0) return `+${abs}`;
  if (n < 0) return `−${abs}`;
  return "0";
}

function HourBar({ hour, min }: { hour: string; min: number }) {
  const pct = Math.min(100, (Math.abs(min) / BAR_SCALE) * 50);
  return (
    <div class="cs-bar-row">
      <span class="cs-bar-row__label">{hour}</span>
      <div class="cs-bar-row__track" aria-hidden="true">
        {min >= 0 ? (
          <span class="cs-bar-row__fill cs-bar-row__fill--pos" style={{ width: `${pct}%` }} />
        ) : (
          <span class="cs-bar-row__fill cs-bar-row__fill--neg" style={{ width: `${pct}%` }} />
        )}
      </div>
      <span class="cs-bar-row__value">{formatSigned(min)}</span>
    </div>
  );
}

/** Full-width research write-up at /casestudy (no map shell, no site nav link). */
export function CaseStudyView() {
  useEffect(() => {
    document.documentElement.classList.add("casestudy-doc");
    const prev = document.title;
    document.title = "Bus history research · Staten Transit";
    return () => {
      document.documentElement.classList.remove("casestudy-doc");
      document.title = prev;
    };
  }, []);

  return (
    <main class="cs-page" id="main" tabindex={-1}>
      <p class="cs-eyebrow">Research case study</p>
      <h1 class="cs-title">What SIM bus history could teach Staten Transit</h1>
      <p class="cs-lead">
        A record of the bus-history and prediction research run in December 2026: what data exists,
        what we measured, one machine-learning experiment, and what was not shipped in the product.
      </p>

      <section class="cs-section" aria-labelledby="cs-q">
        <h2 id="cs-q">1. The starting question</h2>
        <p>
          Staten Transit had not been saving historical bus observations. Live vehicle positions are
          cached briefly and replaced. Jake asked whether any history could support planning a trip
          in advance, estimating travel time, or reporting how often buses run off schedule — and
          whether that justified building our own recorder.
        </p>
        <p>
          The answer: do not build Staten Transit&apos;s own recorder just to attach passenger counts. Use
          the Cornell Tech Bus Observatory archive instead, under CC BY-NC 4.0 (credit Cornell Tech).
          None of this
          research is in the live app yet; the planner still plans from “now” and does not accept a
          future day and time.
        </p>
      </section>

      <section class="cs-section" aria-labelledby="cs-data">
        <h2 id="cs-data">2. Data and coverage</h2>
        <p>
          Primary feed:{" "}
          <code class="cs-path">
            busobservatory-lake/
            <wbr />
            feeds/
            <wbr />
            nyct_mta_bus_gtfsrt/
          </code>
          , SIM routes only. The holiday
          study used 1,328 daily compacted files (Apr 28, 2023 through Dec 27, 2026): 103.5M SIM rows
          across 1,327 service days. Schedules came from MTA Staten Island GTFS plus Internet Archive
          copies when the current file did not cover a day.
        </p>
        <ul>
          <li>
            Archive gap: no files Jan 11–22, 2025 — MLK Day 2025 is missing; Jan 10 and Jan 22, 2025
            are incomplete.
          </li>
          <li>Dec 27, 2026 and Apr 27, 2023 are partial days (cutoff about 13:00 ET).</li>
          <li>
            Trip-id match to GTFS was 100% on most days from Apr 2023 on, except periods without an
            archived schedule (Mar 31–Aug 31, 2024; Jun 29–Aug 30, 2025) and snow-plan P6 days (Jan
            26, Feb 23–24, 2026).
          </li>
        </ul>
      </section>

      <section class="cs-section" aria-labelledby="cs-method">
        <h2 id="cs-method">3. Passage times and trip matching</h2>
        <p>
          GTFS-RT <code>vehicle.stop_id</code> is the <strong>next</strong> stop; snapshots are about
          one minute apart. For each service day, trip, and vehicle, snapshots are sorted and
          repeated next-stop values collapsed. When the next stop advances from A to a later stop on
          the trip, stop A is treated as passed at the midpoint between the last snapshot still
          showing A and the first showing the later stop.
        </p>
        <p>
          Filters drop snapshots whose stop is not on the trip, backward stop changes, and changes
          with more than 120 seconds between snapshots. If a trip appears on two vehicles, the
          vehicle with more passages is kept. A stop skipped between snapshots gets no time; the
          terminal never gets a passage because the next stop never moves past it.
        </p>
        <p>
          The December ETA sample produced 456,968 stop passages on 17,625 trip-days. Comparisons use
          either rider trips (stop pairs on the same run with at least 10 scheduled minutes between
          them) or consecutive stop-to-stop segments. Historical medians use the same route,
          direction, stops, day type (weekday / Saturday / Sunday), and scheduled hour at A, with at
          least five learning-day observations or the pair is uncovered.
        </p>
        <p class="cs-footer" style={{ marginTop: "var(--s-3)", border: 0, padding: 0 }}>
          GTFS direction 0 is toward Manhattan; direction 1 is toward Staten Island.
        </p>
      </section>

      <section class="cs-section" aria-labelledby="cs-eta">
        <h2 id="cs-eta">4. December ETA sample (timetable vs historical median)</h2>
        <p>
          Run Dec 27, 2026. Learning: weekdays Dec 8–11 and Dec 14–18 (9 days); Saturdays Dec 12 and
          19; Sundays Dec 13 and 20. Held out: weekdays Dec 21–23, Saturday Dec 26, Sunday Dec 27
          (partial). Dec 24–25 excluded. This is descriptive statistics only — no model was trained
          for this step.
        </p>

        <h3>Rider trips on held-out days (≥10 min scheduled)</h3>
        <p>1,001,700 pairs from 3,730 trips; historical median covered 888,109 pairs (88.7%).</p>
        <div class="cs-table-wrap">
          <table class="cs-table">
            <thead>
              <tr>
                <th scope="col">Method</th>
                <th scope="col">MAE (min)</th>
                <th scope="col">Within 2 min</th>
                <th scope="col">Within 3 min</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Timetable</td>
                <td class="num">3.28</td>
                <td class="num">34.2%</td>
                <td class="num">47.0%</td>
              </tr>
              <tr>
                <td>Historical median</td>
                <td class="num">
                  <strong>2.97</strong>
                </td>
                <td class="num">
                  <strong>38.5%</strong>
                </td>
                <td class="num">
                  <strong>51.2%</strong>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          History was closer on 56.2% of pairs. MAE improved by 0.24–0.40 min (95% bootstrap CI);
          within-3-min share rose 3.3–5.2 points. Median signed error: timetable −0.2 min; history
          +0.9 min (test week ran lighter than what history learned). Only 39.9% of actual times fell
          inside the learned 25th–75th percentile range.
        </p>

        <h3>Stop-to-stop segments</h3>
        <p>
          98,067 pairs, 87.1% covered. Timetable MAE 0.58 min (91.1% within 2 min). History MAE 0.45
          min (93.4% within 2 min). Gain is real but small on short segments.
        </p>

        <h3>Breakdowns (covered rider-trip pairs)</h3>
        <ul>
          <li>
            <strong>Weekdays</strong> (815,192 pairs): MAE 3.30 → 2.93; within 3 min 46.9% → 51.7%.
            Each held-out weekday improved (Dec 21: 3.24 → 2.87; Dec 22: 3.21 → 2.88; Dec 23: 3.43 →
            3.00).
          </li>
          <li>
            <strong>Saturday Dec 26</strong> (62,093 pairs): history <span class="cs-comp-lose">worse</span>{" "}
            — MAE 3.32 → 3.89; within 3 min 46.4% → 42.1%. Day after Christmas; only two learning
            Saturdays; 55.5% of Saturday pairs had too little history.
          </li>
          <li>
            <strong>Sunday Dec 27 morning</strong> (10,824 pairs): MAE 2.37 → 1.99; 73.3% uncovered.
          </li>
          <li>
            <strong>By hour</strong>: largest win in afternoon outbound peak — 3 PM MAE 4.92 → 3.41;
            4 PM 5.67 → 2.83 (within 3 min 31% → 53%); 5 PM 3.95 → 3.02.{" "}
            <strong>Morning peak worse</strong> with history: 7 AM 3.03 → 3.50; 8 AM 3.65 → 4.12.
          </li>
          <li>
            <strong>By route</strong>: history won on most routes (e.g. SIM1 2.72 → 2.00, SIM34 4.77 →
            3.17). Worse on SIM8, SIM11, SIM15, SIM22, SIM24, SIM25 (e.g. SIM22 3.87 → 4.90).
          </li>
          <li>
            <strong>Trip length</strong>: largest gain on 10–30 min trips (10–20 min: 1.67 → 1.25 MAE).
            Little change on 45+ min trips (60–90 min: 6.92 → 6.67).
          </li>
        </ul>

        <div class="cs-callout">
          <p>
            <strong>Verdict:</strong> On held-out weekdays before Christmas, the historical median beat
            the timetable modestly (~0.3 min MAE, ~4–5 points within 3 minutes), concentrated in the
            weekday afternoon peak where the timetable runs 3–5 minutes short. Weekend evidence is
            weak. This measures travel time once a bus is moving, not whether it leaves on time.
          </p>
        </div>
      </section>

      <section class="cs-section" aria-labelledby="cs-sketch">
        <h2 id="cs-sketch">5. Schedule report sketch (not a live feature)</h2>
        <div class="cs-sketch-banner" role="note">
          Sketch only — not deployed on Staten Transit. Visual reference for how a report might look.
        </div>
        <p>
          Weekday Dec 21–23 rider trips (≥10 min scheduled apart): 820,737 pairs, 3,422 trips.
          Overall median extra time vs schedule +0.41 min; 31.3% more than 3 min slower; 21.8% more
          than 3 min faster. Median arrival lateness at the later stop 3.1 min; 42.9% more than 5 min
          late; 13.8% more than 5 min early.
        </p>

        <div class="cs-metric-row">
          <div class="cs-metric-card">
            <p class="cs-metric-card__value cs-metric-card__value--danger">+1.7 min</p>
            <p class="cs-metric-card__label">Typical ride vs timetable (toward Staten Island)</p>
          </div>
          <div class="cs-metric-card">
            <p class="cs-metric-card__value cs-metric-card__value--danger">62%</p>
            <p class="cs-metric-card__label">Later stop more than 5 min late (toward SI)</p>
          </div>
        </div>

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
                <h4 class="cs-direction-card__title">{row.direction}</h4>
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

        <h3>Extra minutes by hour (toward Staten Island, sketch)</h3>
        <div class="cs-bar-chart" aria-label="Median extra minutes by hour toward Staten Island">
          {SI_HOUR_EXTRAS.map((row) => (
            <HourBar key={row.hour} hour={row.hour} min={row.min} />
          ))}
        </div>

        <h3>Routes toward Staten Island (≥15 trips recorded)</h3>
        <div class="cs-route-list">
          {SI_ROUTE_EXTRAS.map((row) => (
            <div class="cs-route-row" key={row.route}>
              <span class="cs-route-row__pill">{row.route}</span>
              <span class="cs-route-row__meta">
                {row.trips} trips
              </span>
              <span class="cs-route-row__value">{formatSigned(row.min, 1)} min</span>
            </div>
          ))}
        </div>
      </section>

      <section class="cs-section" aria-labelledby="cs-holiday">
        <h2 id="cs-holiday">6. Holidays: faster trips, not gridlock</h2>
        <p>
          Service patterns: Christmas, Thanksgiving, and New Year&apos;s Day run Sunday schedules with
          similar trip counts to nearby Sundays. July 4 runs Saturday service. Reduced weekday service
          on day-after-Thanksgiving, MLK, and Presidents Day (~67–70% of trips). Labor Day 2025–2026
          added extra weekday-labeled trips on top of Sunday service.
        </p>
        <p>
          Relative trip time compares each trip to the median for the same route, direction, stops, and
          service type on ordinary days (1.00 = typical). Every holiday checked was faster than nearby
          ordinary days except Halloween (+1.0 min excess vs baseline) and Sunday Christmas Eve / New
          Year&apos;s Eve 2023.
        </p>
        <div class="cs-table-wrap">
          <table class="cs-table">
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Relative trip time</th>
                <th scope="col">Excess vs schedule Δ (min)</th>
              </tr>
            </thead>
            <tbody>
              {HOLIDAY_RELATIVE.map((row) => (
                <tr key={row.day}>
                  <td>{row.day}</td>
                  <td class="num">{row.rel.toFixed(3)}</td>
                  <td class="num">{formatSigned(row.excessDelta, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Christmas 2026: relative 0.885; median end-to-end 76.5 min vs 82.1 scheduled. Christmas Eve
          weekday years were much faster than a normal weekday; Sunday Christmas Eve 2023 was ordinary
          (relative 1.002). Toward Manhattan, holiday gains are larger (Christmas −9.3 min vs schedule
          excess median; toward Staten Island −4.6 min). Wednesday before Thanksgiving midday toward
          Staten Island was slower than usual (+9.1 min in that slot).
        </p>
      </section>

      <section class="cs-section" aria-labelledby="cs-gridlock">
        <h2 id="cs-gridlock">7. Gridlock and seasons</h2>
        <p>
          The slowest archive days follow snowstorms, not holidays. Jan 25, 2026 (Sunday storm): relative
          trip time 1.173; median stop lateness 10.4 min. Jan 27–30, 2026: relative 1.148–1.281; on Jan 29
          the end-to-end excess versus the schedule was 20.0 min, 18.9 min worse than nearby days
          (toward Manhattan median 107.2 min observed vs 71.9 scheduled). Feb 23–24, 2026 blizzard days
          used P6 trip ids with few trips running.
        </p>
        <p>
          Other slow unexplained days include Mar 10, 2026 (relative 1.169), Sep 10, 2026 (1.173), and
          Dec 11, 2024 (1.134). On ordinary weekdays, 44 of 888 days (5.0%) had end-to-end excess more
          than 5 minutes above nearby days.
        </p>
        <p>
          Seasonally on ordinary weekdays: August is fastest (relative 0.933–0.950). September–December
          runs 1.02–1.07. December afternoon trips toward Manhattan (3–6 PM starts) median 111–117 min
          observed vs 94–99 in January. Note: January 2026 timetable changes shortened scheduled
          afternoon Manhattan trips while observed times stayed high — large “late vs schedule” in 2026
          can reflect the schedule change, not only traffic.
        </p>
      </section>

      <section class="cs-section" aria-labelledby="cs-model">
        <h2 id="cs-model">8. Learned holiday model (held-out 2026 holidays)</h2>
        <p>
          One experiment: LightGBM gradient boosting predicting end-to-end observed trip time.
          Training: 643,348 schedule-matched trips before Jan 1, 2026. Test: 15 holiday-labeled days in
          2026 (9,052 trips; 8,363 with every prediction). Whole days held out. Errors are for ~77 min
          trips — not comparable to the December rider-trip sample (~3 min MAE).
        </p>
        <div class="cs-table-wrap">
          <table class="cs-table">
            <thead>
              <tr>
                <th scope="col">Method</th>
                <th scope="col">Median abs error (min)</th>
                <th scope="col">Within 5 min</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Timetable</td>
                <td class="num">10.05</td>
                <td class="num">27.0%</td>
              </tr>
              <tr>
                <td>Non-holiday historical median</td>
                <td class="num">9.39</td>
                <td class="num">28.7%</td>
              </tr>
              <tr>
                <td>Holiday-aware historical median</td>
                <td class="num">6.88</td>
                <td class="num">38.8%</td>
              </tr>
              <tr>
                <td>Gradient boosting (no holiday feature)</td>
                <td class="num">8.35</td>
                <td class="num">31.2%</td>
              </tr>
              <tr>
                <td>
                  <strong>Gradient boosting (with holiday feature)</strong>
                </td>
                <td class="num">
                  <strong>4.84</strong>
                </td>
                <td class="num">
                  <strong>51.4%</strong>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          The holiday-aware median used earlier years of the same holiday at the route, direction, and
          stop-pair level when possible. Gradient boosting with a holiday flag beat the timetable on 12
          of 14 test days; it lost on Thanksgiving 2026 (9.87 vs 8.87 min MAE) and was about tied on New
          Year&apos;s Day and Memorial Day. Christmas 2026: 6.37 vs 9.08 for the timetable.
        </p>
        <p>
          Ablation: the same model without a holiday feature scored 8.35 min MAE vs{" "}
          <span class="cs-comp-win">4.84</span> with the flag — the holiday feature
          mattered. That does not mean the model is ready for the planner: one holdout year, not tested
          on ordinary or snow days, not served in production.
        </p>
      </section>

      <section class="cs-section" aria-labelledby="cs-ai">
        <h2 id="cs-ai">9. How much AI helped — and is this an AI engineering project?</h2>
        <h3>What was not AI in the product sense</h3>
        <ul>
          <li>
            The December ETA sample and the schedule-report sketch are medians, percentages, and
            comparisons — ordinary descriptive statistics, not a trained model.
          </li>
          <li>
            The holiday and gridlock study is mostly the same: compare days, routes, and seasons in the
            archive.
          </li>
          <li>
            AI coding assistants helped run the research and analysis. That is not the same as an AI
            feature in Staten Transit. No chatbot or LLM feature was recommended; the useful problem is
            prediction from history.
          </li>
        </ul>

        <h3>What already counts toward an AI engineering story</h3>
        <ul>
          <li>A clear prediction question with baselines: published timetable and historical medians.</li>
          <li>Held-out later days with whole trips or whole days kept together.</li>
          <li>
            A learned model compared to those baselines, including ablation with and without a holiday
            feature.
          </li>
          <li>
            Negative results kept visible: history helped weekday afternoons but hurt some mornings,
            some routes, and the Saturday after Christmas.
          </li>
          <li>
            Limits stated: one holdout year; holiday model not tested on ordinary or snow days; thin
            weekend sample; January 2026 timetable change distorts schedule comparisons.
          </li>
        </ul>

        <h3>What is still missing</h3>
        <ul>
          <li>No model is served — planner and arrivals still use live data and the timetable.</li>
          <li>No production evaluation, monitoring, or fallback behavior for predictions.</li>
          <li>The December ETA check did not train a model; it only compared timetable vs median.</li>
        </ul>

        <div class="cs-callout cs-callout--warn">
          <p>
            <strong>Honest summary:</strong> This is a strong data and reliability case study with one
            real machine-learning experiment. It is not yet an AI feature in the product. A fair
            interview line: AI helped find and test a prediction, and the holiday model beat the
            timetable on held-out holiday trips, but the shipped site does not use a model yet. The
            engineering value is the evaluation — baselines, held-out days, and knowing when history is
            worse.
          </p>
        </div>
      </section>

      <section class="cs-section" aria-labelledby="cs-caveats">
        <h2 id="cs-caveats">10. Caveats and what was not built</h2>
        <ul>
          <li>Staten Transit does not store historical runs; this page documents external research only.</li>
          <li>No trip planner date/time picker, no schedule report in the app, no prediction API.</li>
          <li>
            Passage times are inferred (~±30 s uncertainty); archive license is CC BY-NC 4.0 — credit
            Cornell Tech Bus Observatory.
          </li>
          <li>
            Small holiday samples (2–4 occurrences per holiday); overlapping rider-trip pairs mean
            effective sample is trips, not pair count.
          </li>
          <li>
            MLK 2025 missing; schedule gaps in summer 2024 and 2025; P6 snow days lack timetable match.
          </li>
        </ul>
      </section>

      <footer class="cs-footer">
        <p>
          Sources: Cornell Tech Bus Observatory archive (CC BY-NC 4.0); MTA Staten Island GTFS; research
          notes dated Dec 27–28, 2026. Direction 0 = toward Manhattan; direction 1 = toward Staten Island.
        </p>
        <p>Nothing on this page changes live arrivals, the map, or the planner.</p>
      </footer>
    </main>
  );
}
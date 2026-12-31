import { useEffect, useState } from "preact/hooks";
import { getAgency } from "@config/agencies";
import {
  NYC_FERRY_DEVELOPER_TERMS_URL,
  PRIVACY_INTRO_AFFILIATION,
} from "@config/site-copy";
import { SITE_BRAND, SITE_ORIGIN, SITE_TITLE } from "@config/site-share";
import { loadedHealth, type HealthPayload } from "../lib/api";
import { scheduleThroughLabel } from "../lib/about-coverage";
import { useSheetSnap } from "../shell/BottomSheet";

function coverageRows(health: HealthPayload | null): Array<{ name: string; date: string }> {
  if (!health) return [];
  const rows: Array<{ name: string; date: string }> = [];
  const sim = scheduleThroughLabel(health.scheduleCoverageEnd);
  if (sim) rows.push({ name: getAgency("mta-nyct-sim").shortName, date: sim });
  const siferry = scheduleThroughLabel(health.agencies?.siferry?.feedEndDate);
  if (siferry) rows.push({ name: getAgency("nyc-dot-siferry").shortName, date: siferry });
  const nycferry = scheduleThroughLabel(health.agencies?.nycferry?.feedEndDate);
  if (nycferry) rows.push({ name: getAgency("nyc-ferry").shortName, date: nycferry });
  return rows;
}

export function AboutView() {
  useSheetSnap("full");
  const [health, setHealth] = useState(loadedHealth);

  useEffect(() => {
    document.title = `About · ${SITE_BRAND}`;
    return () => {
      document.title = SITE_TITLE;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/health", { headers: { Accept: "application/json" }, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return;
        const payload = (await response.json()) as HealthPayload;
        if (!cancelled) setHealth(payload);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const rows = coverageRows(health);

  return (
    <article class="detail-page privacy-page" aria-labelledby="about-title">
      <header class="detail-header">
        <h1 id="about-title" class="detail-title">
          About
        </h1>
      </header>
      <div class="detail-body privacy-body">
        <p>
          {SITE_BRAND} ({SITE_ORIGIN}) is an unofficial Staten Island express bus
          and ferry viewer. {PRIVACY_INTRO_AFFILIATION}
        </p>
        <h2 class="privacy-heading">What SimBus covers</h2>
        <p>
          SimBus shows live SIM express bus arrivals, Staten Island Ferry
          departure times, and NYC Ferry landings that Staten Island riders use.
          Express bus times and NYC Ferry countdowns are live when the operator
          feed has a prediction. Staten Island Ferry times are the published
          schedule. If NYC Ferry live data is missing, the card falls back to
          the scheduled time and labels it Scheduled.
        </p>
        {rows.length ? (
          <>
            <h2 class="privacy-heading">Schedule coverage</h2>
            <ul class="about-coverage">
              {rows.map((row) => (
                <li key={row.name}>
                  {row.name}: Schedule runs through {row.date}.
                </li>
              ))}
            </ul>
          </>
        ) : null}
        <h2 class="privacy-heading">Sources</h2>
        <p>
          Live express bus arrivals come from MTA Bus Time. Staten Island Ferry
          departure times come from the NYC DOT published schedule; that ferry
          has no public live feed. NYC Ferry schedules, live boat positions, trip
          updates, and service alerts come from NYC Ferry / Connexionz data under
          the{" "}
          <a href={NYC_FERRY_DEVELOPER_TERMS_URL} rel="noopener noreferrer">
            NYC Ferry developer terms
          </a>
          . The browser talks only to this app. The Worker fetches NYC Ferry live
          data; the page never calls Connexionz directly. Map tiles are from
          OpenFreeMap and Esri.
        </p>
        <p class="detail-meta">
          <a href="/">Back to arrivals</a>
          {" · "}
          <a href="/privacy">Privacy</a>
        </p>
      </div>
    </article>
  );
}

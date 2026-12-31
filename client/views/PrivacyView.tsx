import { useEffect } from "preact/hooks";
import { SITE_BRAND, SITE_ORIGIN, SITE_TITLE } from "@config/site-share";
import {
  NYC_FERRY_DEVELOPER_TERMS_URL,
  PRIVACY_INTRO_AFFILIATION,
} from "@config/site-copy";
import { useSheetSnap } from "../shell/BottomSheet";

export function PrivacyView() {
  useSheetSnap("full");

  useEffect(() => {
    document.title = `Privacy · ${SITE_BRAND}`;
    return () => {
      document.title = SITE_TITLE;
    };
  }, []);

  return (
    <article class="detail-page privacy-page" aria-labelledby="privacy-title">
      <header class="detail-header">
        <h1 id="privacy-title" class="detail-title">
          Privacy
        </h1>
      </header>
      <div class="detail-body privacy-body">
        <p>
          {SITE_BRAND} ({SITE_ORIGIN}) is an unofficial Staten Island express bus
          and ferry viewer. {PRIVACY_INTRO_AFFILIATION}
        </p>
        <h2 class="privacy-heading">About this app</h2>
        <p>
          SimBus shows live SIM express bus arrivals, Staten Island Ferry
          departure times, and NYC Ferry landings that Staten Island riders use.
          Express bus times and NYC Ferry countdowns are live when the operator
          feed has a prediction. Staten Island Ferry times are the published
          schedule. If NYC Ferry live data is missing, the card falls back to
          the scheduled time and labels it Scheduled.
        </p>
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
        <h2 class="privacy-heading">Location</h2>
        <p>
          If you choose &quot;Use my location,&quot; coordinates stay in your browser
          and are sent only to this app&apos;s servers to find nearby bus stops and
          label your area. Nearby ferry landings are matched in the browser from
          that same location. Opening a landing asks this app for that
          landing&apos;s times. Reverse geocoding uses{" "}
          <a href="https://nominatim.openstreetmap.org/" rel="noopener noreferrer">
            OpenStreetMap Nominatim
          </a>{" "}
          under their use policy. We do not sell location data.
        </p>
        <h2 class="privacy-heading">Feedback</h2>
        <p>
          Messages you send from the feedback form go to the maintainer by email. Your
          IP address is kept about an hour for rate limiting, then deleted.
        </p>
        <h2 class="privacy-heading">Analytics</h2>
        <p>
          We use{" "}
          <a
            href="https://www.cloudflare.com/web-analytics/"
            rel="noopener noreferrer"
          >
            Cloudflare Web Analytics
          </a>
          , which is cookieless and does not track you across other sites. Ferry
          times did not add another analytics or tracking service.
        </p>
        <p class="detail-meta">
          <a href="/">Back to arrivals</a>
          {" · "}
          <a href="/feedback">Send feedback</a>
        </p>
      </div>
    </article>
  );
}

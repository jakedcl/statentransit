import { useEffect } from "preact/hooks";
import { SITE_BRAND, SITE_ORIGIN, SITE_TITLE } from "@config/site-share";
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
          and ferry viewer. It is not run by the MTA, NYC DOT, or NYC Ferry and
          does not use accounts or sign-in.
        </p>
        <h2 class="privacy-heading">Sources</h2>
        <p>
          Live express bus arrivals come from the MTA Bus Time service. Staten
          Island Ferry departure times come from the NYC DOT published schedule.
          NYC Ferry schedules, live boat positions, and service alerts come from
          NYC Ferry / Connexionz data under the{" "}
          <a href="https://www.ferry.nyc/developer-tools/" rel="noopener noreferrer">
            NYC Ferry developer terms
          </a>
          . Map tiles are from OpenFreeMap and Esri.
        </p>
        <h2 class="privacy-heading">Location</h2>
        <p>
          If you choose &quot;Use my location,&quot; coordinates stay in your browser
          and are sent only to this app&apos;s servers to find nearby stops and label
          your area. Reverse geocoding uses{" "}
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
          , which is cookieless and does not track you across other sites.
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
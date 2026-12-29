import { useEffect } from "preact/hooks";
import { RoutePill } from "../components/ui/RoutePill";
import { Button } from "../components/ui/Button";
import { usePwaInstall } from "../hooks/usePwaInstall";
import { OG_IMAGE_PATH, SITE_BRAND, SITE_TITLE } from "@config/site-share";

export type WelcomeEnterOptions = {
  withGps?: boolean;
};

type WelcomeViewProps = {
  onEnterApp: (options?: WelcomeEnterOptions) => void;
};

const BENEFITS = [
  {
    title: "Buses on the map, moving",
    text: "See express buses on Staten Island and Manhattan—not a list that guesses.",
  },
  {
    title: "Arrivals at your stop",
    text: "Know when SIM3, SIM8, or your line is actually coming before you walk out.",
  },
  {
    title: "Plan home or into the city",
    text: "Trip planning built for the SIM commute, not a generic subway app.",
  },
] as const;

function BenefitIcon({ kind }: { kind: "map" | "clock" | "plan" }) {
  const paths =
    kind === "map" ? (
      <>
        <path d="M3 6.5 9 4l6 2.5v11L9 19l-6-2.5z" />
        <path d="M9 4v15M15 6.5V17.5" />
      </>
    ) : kind === "clock" ? (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ) : (
      <>
        <path d="M4 19V5" />
        <path d="M4 19h16" />
        <path d="m7 15 4-6 3 4 5-7" />
      </>
    );
  return (
    <span class="welcome-benefit__icon" aria-hidden="true">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        {paths}
      </svg>
    </span>
  );
}

export function WelcomeView({ onEnterApp }: WelcomeViewProps) {
  const { canInstall, isIos, promptInstall } = usePwaInstall();

  useEffect(() => {
    document.title = SITE_TITLE;
    document.documentElement.classList.add("welcome-doc");
    return () => {
      document.documentElement.classList.remove("welcome-doc");
      document.title = SITE_TITLE;
    };
  }, []);

  return (
    <main class="welcome-page">
      <div class="welcome-page__copy">
        <header class="welcome-hero">
          <h1 class="welcome-hero__brand">{SITE_BRAND}</h1>
          <p class="welcome-hero__promise">Know exactly when your express bus is coming</p>
          <p class="welcome-hero__sub">Live Staten Island express buses—for the wait at Eltingville, Hylan, or Midtown.</p>
        </header>

        <ul class="welcome-benefits" aria-label="Why SimBus">
          {BENEFITS.map((row, i) => (
            <li class="welcome-benefit" key={row.title}>
              <BenefitIcon kind={i === 0 ? "map" : i === 1 ? "clock" : "plan"} />
              <div>
                <h2 class="welcome-benefit__title">{row.title}</h2>
                <p class="welcome-benefit__text">{row.text}</p>
              </div>
            </li>
          ))}
        </ul>

        <div class="welcome-actions">
          <Button type="button" onClick={() => onEnterApp({ withGps: true })}>
            Show buses near me
          </Button>
          <Button type="button" variant="secondary" onClick={() => onEnterApp()}>
            Open the app
          </Button>
        </div>

        <section class="welcome-install" aria-labelledby="welcome-install-title">
          <h2 id="welcome-install-title" class="welcome-install__title">
            Add to Home Screen
          </h2>
          {isIos ? (
            <p class="welcome-install__text">
              In Safari, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. Open
              SimBus like any other app—no App Store, no account.
            </p>
          ) : canInstall ? (
            <>
              <p class="welcome-install__text">
                Install SimBus on this phone for a full-screen shortcut from your home screen.
              </p>
              <Button
                type="button"
                variant="secondary"
                class="welcome-install__btn"
                onClick={() => void promptInstall()}
              >
                Install app
              </Button>
            </>
          ) : (
            <p class="welcome-install__text">
              On Android, use your browser menu to install this site as an app. On iPhone, use
              Safari Share → Add to Home Screen.
            </p>
          )}
        </section>

        <footer class="welcome-footer">
          <p class="welcome-footer__trust">
            Free. No ads. No account. Unofficial—not run by the MTA.
          </p>
          <nav class="welcome-footer__links" aria-label="Legal and feedback">
            <a href="/privacy">Privacy</a>
            <a href="/feedback">Feedback</a>
          </nav>
        </footer>
      </div>

      <div class="welcome-page__visual welcome-visual" aria-hidden="true">
        <div class="welcome-phone">
          <div class="welcome-phone__screen">
            <img src={OG_IMAGE_PATH} alt="" width={390} height={844} decoding="async" />
            <span class="welcome-phone__live">
              <span class="welcome-phone__live-dot" />
              Live now
            </span>
            <div class="welcome-phone__routes">
              <RoutePill route="SIM8" size="chip" />
              <RoutePill route="SIM3C" size="chip" />
              <RoutePill route="SIM33" size="chip" />
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
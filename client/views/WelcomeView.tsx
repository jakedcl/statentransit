import { useEffect } from "preact/hooks";
import { Button } from "../components/ui/Button";
import { usePwaInstall } from "../hooks/usePwaInstall";
import { useWelcomeLiveBuses } from "../hooks/useWelcomeLiveBuses";
import { WELCOME_APP_PREVIEW_PATH } from "@config/welcome-assets";
import { BrandWordmark } from "../components/BrandWordmark";
import { SITE_TITLE } from "@config/site-share";

export type WelcomeEnterOptions = {
  withGps?: boolean;
};

type WelcomeViewProps = {
  onEnterApp: (options?: WelcomeEnterOptions) => void;
};

const BENEFITS = [
  { title: "Live map", text: "Express buses on Staten Island and Manhattan" },
  { title: "Your stop", text: "Real arrivals—not a guess from yesterday’s schedule" },
  { title: "Your commute", text: "Plan in and out of the city like a local" },
] as const;

function IosShareIcon() {
  return (
    <svg
      class="welcome-install__share-icon"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      aria-hidden="true"
    >
      <path d="M12 3v12M7 8l5-5 5 5" />
      <path d="M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />
    </svg>
  );
}

function WelcomeCtaBar({
  onEnterApp,
  variant,
}: WelcomeViewProps & { variant: "hero" | "dock" }) {
  return (
    <div
      class={`welcome-cta-bar welcome-cta-bar--${variant}`}
      role="group"
      aria-label="Get started"
    >
      <Button type="button" onClick={() => onEnterApp({ withGps: true })}>
        Show buses near me
      </Button>
      <Button type="button" variant="secondary" onClick={() => onEnterApp()}>
        Open the app
      </Button>
    </div>
  );
}

export function WelcomeView({ onEnterApp }: WelcomeViewProps) {
  const { isIos, showInstallSection, canInstall, promptInstall } = usePwaInstall();
  const liveBuses = useWelcomeLiveBuses();

  useEffect(() => {
    document.title = SITE_TITLE;
    document.documentElement.classList.add("welcome-doc");
    return () => {
      document.documentElement.classList.remove("welcome-doc");
      document.title = SITE_TITLE;
    };
  }, []);

  return (
    <div class="welcome-shell">
      <main class="welcome-page">
        <div class="welcome-hero">
          <div class="welcome-hero__copy">
            <header class="welcome-top">
              <div class="welcome-brand">
                <img
                  class="welcome-brand__icon"
                  src="/apple-touch-icon.png"
                  alt=""
                  width={60}
                  height={60}
                  decoding="async"
                />
                <div class="welcome-brand__wordmark">
                  <BrandWordmark />
                </div>
              </div>
              <h1 class="welcome-headline">Know exactly when your express bus is coming</h1>
              {liveBuses != null ? (
                <p class="welcome-live-pill" role="status">
                  <span class="welcome-live-pill__dot" aria-hidden="true" />
                  {liveBuses} SIM {liveBuses === 1 ? "bus" : "buses"} running now
                </p>
              ) : null}
            </header>
            <WelcomeCtaBar variant="hero" onEnterApp={onEnterApp} />
          </div>

          <figure class="welcome-app-preview">
            <div class="welcome-app-preview__frame">
              <img
                src={WELCOME_APP_PREVIEW_PATH}
                alt="SimBus map with live express buses and nearby arrival times"
                width={375}
                height={812}
                decoding="async"
                fetchpriority="high"
              />
            </div>
          </figure>
        </div>

        <ul class="welcome-benefits" aria-label="What you get">
          {BENEFITS.map((row) => (
            <li class="welcome-benefit" key={row.title}>
              <span class="welcome-benefit__mark" aria-hidden="true" />
              <span class="welcome-benefit__copy">
                <strong>{row.title}</strong>
                <span>{row.text}</span>
              </span>
            </li>
          ))}
        </ul>

        {showInstallSection ? (
          <section class="welcome-install" aria-labelledby="welcome-install-title">
            <h2 id="welcome-install-title" class="welcome-install__title">
              Add to Home Screen
            </h2>
            {isIos ? (
              <p class="welcome-install__text">
                Tap <IosShareIcon /> <strong>Share</strong>, then <strong>Add to Home Screen</strong>.
                Opens like any app—free, no account.
              </p>
            ) : canInstall ? (
              <Button type="button" variant="secondary" onClick={() => void promptInstall()}>
                Install SimBus
              </Button>
            ) : null}
          </section>
        ) : null}

        <footer class="welcome-footer">
          <p class="welcome-footer__trust">
            Free. No ads. No account. Unofficial—not run by the MTA.
          </p>
          <nav class="welcome-footer__links" aria-label="Legal and feedback">
            <a href="/privacy">Privacy</a>
            <a href="/feedback">Feedback</a>
          </nav>
        </footer>
      </main>

      <WelcomeCtaBar variant="dock" onEnterApp={onEnterApp} />
    </div>
  );
}
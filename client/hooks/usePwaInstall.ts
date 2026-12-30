import { useEffect, useState } from "preact/hooks";
import { isAndroidChrome, isIosSafari, isStandaloneDisplayMode } from "../lib/welcome-install";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export function usePwaInstall(): {
  canInstall: boolean;
  isIos: boolean;
  isAndroid: boolean;
  isStandalone: boolean;
  showInstallSection: boolean;
  promptInstall: () => Promise<void>;
} {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIos] = useState(isIosSafari);
  const [isAndroid] = useState(isAndroidChrome);
  const [isStandalone] = useState(isStandaloneDisplayMode);

  useEffect(() => {
    const onBip = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBip);
    return () => window.removeEventListener("beforeinstallprompt", onBip);
  }, []);

  const promptInstall = async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    setDeferred(null);
  };

  const canInstall = deferred != null;
  const showInstallSection =
    !isStandalone && (isIos || (isAndroid && canInstall));

  return { canInstall, isIos, isAndroid, isStandalone, showInstallSection, promptInstall };
}
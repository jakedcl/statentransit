import { useEffect, useState } from "preact/hooks";
import { Banner } from "../components/ui/Banner";
import { SIMBUS_BUSY_USER_MESSAGE } from "../lib/api-errors";
import {
  clearServiceBusy,
  serviceBusyVisible,
  subscribeServiceBusy,
} from "../lib/service-busy";

export function ServiceBusyBanner() {
  const [show, setShow] = useState(serviceBusyVisible());

  useEffect(() => subscribeServiceBusy(() => setShow(serviceBusyVisible())), []);

  if (!show) return null;

  return (
    <div class="service-busy-banner">
      <Banner>
        {SIMBUS_BUSY_USER_MESSAGE}{" "}
        <button
          type="button"
          class="ui-btn ui-btn--ghost ui-btn--sm"
          onClick={() => {
            clearServiceBusy();
            setShow(false);
          }}
        >
          Dismiss
        </button>
      </Banner>
    </div>
  );
}
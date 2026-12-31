import { useEffect, useState } from "preact/hooks";
import { Banner } from "../components/ui/Banner";
import {
  feedOutageMessages,
  subscribeFeedStatus,
} from "../lib/feed-status";
import { serviceBusyVisible, subscribeServiceBusy } from "../lib/service-busy";
import { useOnlineStatus } from "../hooks/useOnlineStatus";

/**
 * One notice at a time: offline and SimBus busy win over a feed outage.
 * Home and Plan already show their own offline banners.
 */
export function FeedNotice() {
  const offline = useOnlineStatus();
  const [busy, setBusy] = useState(serviceBusyVisible());
  const [messages, setMessages] = useState(feedOutageMessages());

  useEffect(() => subscribeServiceBusy(() => setBusy(serviceBusyVisible())), []);
  useEffect(() => subscribeFeedStatus(() => setMessages(feedOutageMessages())), []);

  if (offline || busy || messages.length === 0) return null;

  return (
    <div class="service-busy-banner feed-notice">
      {messages.map((message) => (
        <Banner key={message}>{message}</Banner>
      ))}
    </div>
  );
}

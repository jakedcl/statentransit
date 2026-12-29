import { useEffect, useRef, useState } from "preact/hooks";
import {
  FEEDBACK_EMAIL_MAX,
  FEEDBACK_MESSAGE_MAX,
  looksLikeEmail,
} from "@config/feedback";
import { SITE_BRAND, SITE_TITLE } from "@config/site-share";
import { Button } from "../components/ui/Button";
import { StateBlock } from "../components/ui/StateBlock";
import { sendFeedback } from "../lib/api";
import { useSheetSnap } from "../shell/BottomSheet";

function newSubmitId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

export function FeedbackView() {
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [phase, setPhase] = useState<"writing" | "sending" | "sent">("writing");
  const [error, setError] = useState<string | null>(null);
  const openedAt = useRef(Date.now());
  // Kept across retries of the same text, so a message that did arrive isn't sent twice.
  const submitId = useRef(newSubmitId());
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  useSheetSnap("full");

  useEffect(() => {
    document.title = `Send feedback · ${SITE_BRAND}`;
    return () => {
      document.title = SITE_TITLE;
    };
  }, []);

  const edit = (set: (value: string) => void, value: string) => {
    submitId.current = newSubmitId();
    setError(null);
    set(value);
  };

  const submit = async (e: Event) => {
    e.preventDefault();
    if (phase !== "writing") return;
    if (!message.trim()) {
      setError("Write a message first.");
      messageRef.current?.focus();
      return;
    }
    if (email.trim() && !looksLikeEmail(email.trim())) {
      setError("Check your email address, or leave it blank.");
      emailRef.current?.focus();
      return;
    }
    setPhase("sending");
    setError(null);
    const failure = await sendFeedback({
      id: submitId.current,
      message: message.trim(),
      email: email.trim(),
      website,
      openMs: Date.now() - openedAt.current,
    });
    if (failure) {
      setError(failure);
      setPhase("writing");
      return;
    }
    setMessage("");
    setEmail("");
    setPhase("sent");
  };

  if (phase === "sent") {
    return (
      <div role="status">
        <StateBlock
          message="Sent. Thank you!"
          action={
            <a href="/" class="ui-btn ui-btn--secondary">
              Back to buses
            </a>
          }
        />
      </div>
    );
  }

  const sending = phase === "sending";
  return (
    <section class="detail-page" aria-labelledby="feedback-title">
      <header class="detail-header">
        <h1 id="feedback-title" class="detail-title">
          Send feedback
        </h1>
      </header>
      <form class="feedback-form" onSubmit={(e) => void submit(e)} noValidate>
        <label class="feedback-form__field">
          <span class="feedback-form__label">What’s wrong, or what would help?</span>
          <textarea
            ref={messageRef}
            class="feedback-form__input"
            name="message"
            rows={5}
            maxLength={FEEDBACK_MESSAGE_MAX}
            required
            disabled={sending}
            value={message}
            onInput={(e) => edit(setMessage, e.currentTarget.value)}
          />
        </label>
        <label class="feedback-form__field">
          <span class="feedback-form__label">Your email, if you want a reply</span>
          <input
            ref={emailRef}
            class="feedback-form__input"
            type="email"
            name="email"
            autocomplete="email"
            maxLength={FEEDBACK_EMAIL_MAX}
            disabled={sending}
            value={email}
            onInput={(e) => edit(setEmail, e.currentTarget.value)}
          />
        </label>
        <div class="feedback-form__trap" aria-hidden="true">
          <label>
            Leave this empty
            <input
              name="website"
              tabIndex={-1}
              autocomplete="off"
              value={website}
              onInput={(e) => setWebsite(e.currentTarget.value)}
            />
          </label>
        </div>
        {error ? (
          <p class="feedback-form__error" role="alert">
            {error}
          </p>
        ) : null}
        <Button type="submit" disabled={sending}>
          {sending ? "Sending…" : "Send"}
        </Button>
        <p class="detail-meta">
          This goes to the person who makes {SITE_BRAND}, not the MTA. It includes which browser you use.{" "}
          <a href="/privacy">Privacy</a>
        </p>
      </form>
    </section>
  );
}

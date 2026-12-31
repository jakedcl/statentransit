import { useContext, useEffect, useState } from "preact/hooks";
import { Button } from "../components/ui/Button";
import { IconButton } from "../components/ui/IconButton";
import { fetchHealth, loadedHealth } from "../lib/api";
import { coverageDate, nyInputValue, parseNyInput, ScheduleClock } from "../lib/schedule-clock";
import { IconClose } from "./shell-icons";

export function SchedulePicker({
  onChange,
  close,
  title = "Nearby arrivals",
  dialogLabel = "Preview nearby arrivals",
  submitLabel = "Show schedule",
  note = "New York time · Scheduled buses only",
  value,
  liveResetLabel = "Back to live",
  showLiveReset,
}: {
  onChange: (at?: Date) => void;
  close: () => void;
  title?: string;
  dialogLabel?: string;
  submitLabel?: string;
  note?: string;
  /** Current choice. Home leaves this unset and reads the nearby clock. */
  value?: Date;
  liveResetLabel?: string;
  showLiveReset?: boolean;
}) {
  const clockAt = useContext(ScheduleClock);
  const current = value ?? clockAt;
  const reset = showLiveReset ?? Boolean(clockAt);
  const [health, setHealth] = useState(loadedHealth);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState(() => nyInputValue(current ?? new Date()));
  const [day, time] = draft.split("T");
  const start = coverageDate(health?.scheduleCoverageStart);
  const end = coverageDate(health?.scheduleCoverageEnd);
  const date = parseNyInput(draft);
  const outside = (start && day < start) || (end && day > end);

  useEffect(() => {
    if (!health) void fetchHealth().then(setHealth).catch(() => setFailed(true));
  }, [health]);

  return (
    <div class="locate-custom" id="schedule-picker" role="dialog"
      aria-label={dialogLabel}>
      <form class="schedule-picker"
        onSubmit={(event) => {
          event.preventDefault();
          if (date && !outside && start && end) onChange(date);
        }}>
        <div class="locate-custom__head">
          <h2 class="locate-custom__title">{title}</h2>
          <IconButton label="Close" onClick={close}><IconClose /></IconButton>
        </div>
        <div class="schedule-picker__fields">
          <label>Date
            <input type="date" required min={start} max={end} value={day}
              onInput={(e) => setDraft(e.currentTarget.value + "T" + time)} />
          </label>
          <label>Time
            <input type="time" required value={time}
              onInput={(e) => setDraft(day + "T" + e.currentTarget.value)} />
          </label>
        </div>
        <p role="status">
          {!health && !failed ? "Checking schedule…"
            : !start || !end ? "Schedule unavailable. Try again later."
            : outside ? `Choose a date from ${start} to ${end}.`
            : !date && day && time ? "That time doesn’t exist in New York."
            : note}
        </p>
        <Button type="submit" disabled={!date || !!outside || !start || !end}>{submitLabel}</Button>
        {reset && <Button variant="secondary" onClick={() => onChange()}>{liveResetLabel}</Button>}
      </form>
    </div>
  );
}

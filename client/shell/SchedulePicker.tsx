import { useContext, useEffect, useState } from "preact/hooks";
import { Button } from "../components/ui/Button";
import { IconButton } from "../components/ui/IconButton";
import { fetchHealth, loadedHealth } from "../lib/api";
import { coverageDate, nyInputValue, parseNyInput, ScheduleClock } from "../lib/schedule-clock";
import { IconClose } from "./shell-icons";

export function SchedulePicker({ onChange, close }: {
  onChange: (at?: Date) => void;
  close: () => void;
}) {
  const at = useContext(ScheduleClock);
  const [health, setHealth] = useState(loadedHealth);
  const [failed, setFailed] = useState(false);
  const [value, setValue] = useState(() => nyInputValue(at ?? new Date()));
  const [day, time] = value.split("T");
  const start = coverageDate(health?.scheduleCoverageStart);
  const end = coverageDate(health?.scheduleCoverageEnd);
  const date = parseNyInput(value);
  const outside = (start && day < start) || (end && day > end);

  useEffect(() => {
    if (!health) void fetchHealth().then(setHealth).catch(() => setFailed(true));
  }, [health]);

  return (
    <div class="locate-custom" id="schedule-picker" role="dialog"
      aria-label="Preview nearby arrivals">
      <form class="schedule-picker"
        onSubmit={(event) => {
          event.preventDefault();
          if (date && !outside && start && end) onChange(date);
        }}>
        <div class="locate-custom__head">
          <h2 class="locate-custom__title">Nearby arrivals</h2>
          <IconButton label="Close" onClick={close}><IconClose /></IconButton>
        </div>
        <div class="schedule-picker__fields">
          <label>Date
            <input type="date" required min={start} max={end} value={day}
              onInput={(e) => setValue(e.currentTarget.value + "T" + time)} />
          </label>
          <label>Time
            <input type="time" required value={time}
              onInput={(e) => setValue(day + "T" + e.currentTarget.value)} />
          </label>
        </div>
        <p role="status">
          {!health && !failed ? "Checking schedule…"
            : !start || !end ? "Schedule unavailable. Try again later."
            : outside ? `Choose a date from ${start} to ${end}.`
            : !date && day && time ? "That time doesn’t exist in New York."
            : "New York time · Scheduled buses only"}
        </p>
        <Button type="submit" disabled={!date || !!outside || !start || !end}>Show schedule</Button>
        {at && <Button variant="secondary" onClick={() => onChange()}>Back to live</Button>}
      </form>
    </div>
  );
}

type Listener = () => void;

let listeners: Listener[] = [];
let busy = false;

export function subscribeServiceBusy(listener: Listener): () => void {
  listeners.push(listener);
  return () => {
    listeners = listeners.filter((l) => l !== listener);
  };
}

export function serviceBusyVisible(): boolean {
  return busy;
}

export function notifyServiceBusy(): void {
  if (busy) return;
  busy = true;
  for (const listener of listeners) listener();
}

export function clearServiceBusy(): void {
  if (!busy) return;
  busy = false;
  for (const listener of listeners) listener();
}

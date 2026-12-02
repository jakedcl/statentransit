const KEY = "statentransit.networkMap.hiddenRoutes";

function safeRead(): string[] | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    return parsed.filter((r): r is string => typeof r === "string");
  } catch {
    return null;
  }
}

function safeWrite(routes: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(routes));
  } catch {
    /* ignore */
  }
}

export function readHiddenNetworkRoutes(allRoutes: string[]): Set<string> {
  const stored = safeRead();
  if (!stored) return new Set();
  const allowed = new Set(allRoutes);
  return new Set(stored.filter((r) => allowed.has(r)));
}

export function writeHiddenNetworkRoutes(hidden: Set<string>) {
  safeWrite([...hidden]);
}

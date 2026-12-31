import { buildNet, type Net, type RawNet } from "@planner";
import { plannerRegionOf } from "@config/planner-regions";

export const PLAN_NET_POINTER_PATH = "/data/transit-net.json";
export const PLAN_NET_RECHECK_MS = 60 * 60 * 1000;

export type PlanNetPointer = {
  path: string;
  hash: string;
  firstDate: string;
  feeds: Record<string, { through: string }>;
};

export type PlanNetErrorCode = "not_json" | "bad_pointer" | "bad_net" | "network";

export class PlanNetError extends Error {
  readonly code: PlanNetErrorCode;

  constructor(code: PlanNetErrorCode, message: string) {
    super(message);
    this.name = "PlanNetError";
    this.code = code;
  }
}

type LoadedPlanNet = {
  pointer: PlanNetPointer;
  raw: RawNet;
  net: Net;
  loadedAt: number;
};

let loaded: LoadedPlanNet | null = null;
let pending: LoadedPlanNet | null = null;
let inflight: Promise<Net> | null = null;
let planning = 0;
let lastPointerCheck = 0;
let listening = false;

function isPointer(value: unknown): value is PlanNetPointer {
  if (!value || typeof value !== "object") return false;
  const row = value as PlanNetPointer;
  return (
    typeof row.path === "string" &&
    row.path.startsWith("/data/transit-net-") &&
    row.path.endsWith(".json") &&
    typeof row.hash === "string" &&
    typeof row.firstDate === "string" &&
    Boolean(row.feeds) &&
    typeof row.feeds === "object"
  );
}

function isRawNet(value: unknown): value is RawNet {
  if (!value || typeof value !== "object") return false;
  const row = value as RawNet;
  return (
    typeof row.firstDate === "string" &&
    Boolean(row.feeds) &&
    Boolean(row.stops) &&
    Boolean(row.routes) &&
    Array.isArray(row.services) &&
    Array.isArray(row.patterns)
  );
}

async function fetchJson(path: string, cache: RequestCache): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(path, {
      headers: { Accept: "application/json" },
      cache,
    });
  } catch (error) {
    throw new PlanNetError(
      "network",
      error instanceof Error ? error.message : "Could not load the schedule",
    );
  }
  const contentType = response.headers.get("Content-Type") ?? "";
  const text = await response.text();
  const trimmed = text.trim();
  const looksJson =
    contentType.toLowerCase().includes("application/json") || trimmed.startsWith("{");
  if (!response.ok || !looksJson || trimmed.startsWith("<")) {
    throw new PlanNetError("not_json", `Schedule ${path} was not JSON`);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new PlanNetError("not_json", `Schedule ${path} was not JSON`);
  }
}

async function readPointer(): Promise<PlanNetPointer> {
  const body = await fetchJson(PLAN_NET_POINTER_PATH, "no-store");
  if (!isPointer(body)) {
    throw new PlanNetError("bad_pointer", "Schedule pointer was not valid");
  }
  return body;
}

async function readNet(pointer: PlanNetPointer): Promise<RawNet> {
  const body = await fetchJson(pointer.path, "force-cache");
  if (!isRawNet(body)) {
    throw new PlanNetError("bad_net", "Schedule file was not a planner network");
  }
  return body;
}

function expand(raw: RawNet): Net {
  return buildNet(raw, plannerRegionOf);
}

function applyLoaded(next: LoadedPlanNet): Net {
  loaded = next;
  pending = null;
  lastPointerCheck = Date.now();
  return next.net;
}

async function download(pointer?: PlanNetPointer): Promise<LoadedPlanNet> {
  let current = pointer ?? (await readPointer());
  try {
    const raw = await readNet(current);
    return { pointer: current, raw, net: expand(raw), loadedAt: Date.now() };
  } catch (error) {
    if (!(error instanceof PlanNetError) || error.code !== "not_json") throw error;
    current = await readPointer();
    const raw = await readNet(current);
    return { pointer: current, raw, net: expand(raw), loadedAt: Date.now() };
  }
}

function listenForReturn(): void {
  if (listening || typeof document === "undefined") return;
  listening = true;
  const onReturn = () => {
    if (document.visibilityState !== "visible") return;
    void recheckPlanNet();
  };
  document.addEventListener("visibilitychange", onReturn);
  window.addEventListener("focus", onReturn);
}

/** Load the hashed schedule once. The home page must not call this. */
export async function loadPlanNet(): Promise<Net> {
  listenForReturn();
  if (loaded) {
    void recheckPlanNet();
    return loaded.net;
  }
  inflight ??= download()
    .then((next) => applyLoaded(next))
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export function loadedPlanNet(): Net | null {
  return loaded?.net ?? null;
}

export function loadedPlanPointer(): PlanNetPointer | null {
  return loaded?.pointer ?? null;
}

export function loadedPlanRaw(): RawNet | null {
  return loaded?.raw ?? null;
}

/** Hold schedule swaps while a plan is on screen. */
export function beginPlanNetUse(): void {
  planning += 1;
}

export function endPlanNetUse(): void {
  planning = Math.max(0, planning - 1);
  if (planning === 0 && pending) applyLoaded(pending);
}

/** Recheck the pointer after an hour away. Swap only between plans. */
export async function recheckPlanNet(now = Date.now()): Promise<boolean> {
  if (!loaded) return false;
  if (now - lastPointerCheck < PLAN_NET_RECHECK_MS) return false;
  lastPointerCheck = now;
  try {
    const pointer = await readPointer();
    if (pointer.hash === loaded.pointer.hash && pointer.path === loaded.pointer.path) {
      return false;
    }
    const next = await download(pointer);
    if (planning > 0) {
      pending = next;
      return false;
    }
    applyLoaded(next);
    return true;
  } catch {
    return false;
  }
}

export function resetPlanNetForTests(): void {
  loaded = null;
  pending = null;
  inflight = null;
  planning = 0;
  lastPointerCheck = 0;
}

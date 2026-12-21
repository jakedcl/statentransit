#!/usr/bin/env node
/**
 * Compare MTA agency-wide SIRI vehicle feed size/latency (detail levels).
 * Usage: MTA_BUSTIME_API_KEY=... node scripts/benchmark-operator-vm.mjs
 */
const key = process.env.MTA_BUSTIME_API_KEY?.trim();
if (!key) {
  console.error("Set MTA_BUSTIME_API_KEY to run this benchmark.");
  process.exit(1);
}

const levels = ["minimum", "basic", "normal"];
const base =
  "https://bustime.mta.info/api/siri/vehicle-monitoring.json?version=2&OperatorRef=MTA%20NYCT";

for (const level of levels) {
  const url = `${base}&VehicleMonitoringDetailLevel=${level}&key=${encodeURIComponent(key)}`;
  const start = performance.now();
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  const buf = await res.arrayBuffer();
  const ms = performance.now() - start;
  let vehicles = 0;
  try {
    const data = JSON.parse(new TextDecoder().decode(buf));
    const deliveries =
      data?.Siri?.ServiceDelivery?.VehicleMonitoringDelivery ?? [];
    for (const d of deliveries) {
      vehicles += (d?.VehicleActivity ?? []).length;
    }
  } catch {
    vehicles = -1;
  }
  console.log(
    `${level.padEnd(8)} http=${res.status} bytes=${buf.byteLength} time_ms=${Math.round(ms)} activities=${vehicles}`,
  );
}

const gtfsUrl = `https://gtfsrt.prod.obanyc.com/vehiclePositions?key=${encodeURIComponent(key)}`;
const gtfsStart = performance.now();
const gtfsRes = await fetch(gtfsUrl, { signal: AbortSignal.timeout(15_000) });
const gtfsBuf = await gtfsRes.arrayBuffer();
console.log(
  `gtfs-rt   http=${gtfsRes.status} bytes=${gtfsBuf.byteLength} time_ms=${Math.round(performance.now() - gtfsStart)}`,
);
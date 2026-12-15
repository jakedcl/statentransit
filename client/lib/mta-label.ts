import {
  canonicalHeadsign,
  formatMtaDisplayName,
  mtaLabelForWrappedDisplay,
  titleCaseMtaLabel,
} from "@config/destination-label";

export { formatMtaDisplayName, mtaLabelForWrappedDisplay, titleCaseMtaLabel };

/** Short readable headsign: MIDTOWN via … 6 AV → Midtown via 6 Av */
export function shortHeadsign(destinationName: string): string {
  return canonicalHeadsign(destinationName);
}

export function headsignGroupKey(destinationName: string): string {
  return shortHeadsign(destinationName);
}

/** Section label when multiple headsigns exist on a route page. */
export function sectionHeadingForDest(destinationName: string): string {
  const primary = destinationName.split(/\s+via\s+/i)[0].trim().toLowerCase();
  if (primary.includes("midtown")) return "To Midtown";
  if (
    primary.includes("downtown") ||
    primary.includes("soho") ||
    primary.includes("greenwich") ||
    primary.includes("frankfort")
  ) {
    return "To Downtown";
  }
  if (
    primary.includes("port") ||
    primary.includes("richmond") ||
    primary.includes("rchmnd") ||
    primary.includes("mariners") ||
    primary.includes("eltingville") ||
    primary.includes("harbor")
  ) {
    return "To Staten Island";
  }
  return `To ${titleCaseMtaLabel(primary)}`;
}

export function vehicleProgressScore(v: {
  numberOfStopsAway: number | null;
  distanceFromStopMeters: number | null;
  proximityText: string | null;
}): number {
  if (v.proximityText === "approaching" || v.numberOfStopsAway === 0) return 0;
  if (v.numberOfStopsAway != null && v.numberOfStopsAway > 0) {
    return v.numberOfStopsAway;
  }
  if (v.distanceFromStopMeters != null) {
    return 50 + v.distanceFromStopMeters / 200;
  }
  return 9999;
}

/** The number printed on the bus-stop sign: MTA_200535 → 200535. */
export function stopCode(stopId: string): string {
  return stopId.replace(/^MTA(?:\s+NYCT)?_/, "");
}

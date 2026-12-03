const STREET_ABBREVS: Record<string, string> = {
  av: "Av",
  ave: "Av",
  st: "St",
  blvd: "Blvd",
  rd: "Rd",
  dr: "Dr",
  ln: "Ln",
  pl: "Pl",
  ct: "Ct",
  sq: "Sq",
  expy: "Expy",
  pkwy: "Pkwy",
  ter: "Ter",
  fdr: "FDR",
  si: "SI",
};

const LOWERCASE_WORDS = new Set(["of", "the", "at", "and", "to", "via", "on", "in"]);
const ROMAN_NUMERAL = /^(?=[ivx]+$)x{0,3}(?:ix|iv|v?i{0,3})$/i;

function titleWord(word: string, index: number): string {
  const cleaned = word.replace(/^["']+|["']+$/g, "");
  if (!cleaned) return cleaned;
  if (/^\d+$/.test(cleaned)) return cleaned;
  const low = cleaned.toLowerCase();
  if (STREET_ABBREVS[low]) return STREET_ABBREVS[low];
  if (ROMAN_NUMERAL.test(cleaned)) return cleaned.toUpperCase();
  if (index > 0 && LOWERCASE_WORDS.has(low)) return low;
  return low.charAt(0).toUpperCase() + low.slice(1);
}

function stripQuotes(s: string): string {
  return s
    .trim()
    .replace(/^["']+|["']+$/g, "")
    .replace(/["']/g, "");
}

/** Title-case MTA stop/location strings (6 AV/W 15 ST → 6 Av / W 15 St). */
export function titleCaseMtaLabel(raw: string | null | undefined): string {
  if (!raw?.trim()) return "";
  const segments = stripQuotes(raw).split("/").filter((segment) => segment.trim());
  return segments
    .map((seg) =>
      seg
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map(titleWord)
        .join(" "),
    )
    .join(" / ");
}

/** Short readable headsign: MIDTOWN via … 6 AV → Midtown via 6 Av */
export function shortHeadsign(destinationName: string): string {
  const parts = destinationName.split(/\s+via\s+/i);
  if (parts.length < 2) return titleCaseMtaLabel(destinationName);
  const head = titleCaseMtaLabel(parts[0]);
  const tail = titleCaseMtaLabel(parts[parts.length - 1]);
  return `${head} via ${tail}`;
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

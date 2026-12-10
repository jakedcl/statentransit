/**
 * Shared MTA destination / headsign formatting for API rows and UI.
 * Keep live SIRI and GTFS timetable labels visually consistent.
 */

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

/** Readable headsign: MIDTOWN via … 6 AV → Midtown via 6 Av */
export function canonicalHeadsign(raw: string | null | undefined): string {
  if (!raw?.trim()) return "";
  const parts = raw.split(/\s+via\s+/i);
  if (parts.length < 2) return titleCaseMtaLabel(raw);
  const head = titleCaseMtaLabel(parts[0]);
  const tail = titleCaseMtaLabel(parts[parts.length - 1]);
  return `${head} via ${tail}`;
}
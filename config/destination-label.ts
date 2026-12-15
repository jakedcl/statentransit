/**
 * Shared MTA destination / headsign formatting for API rows and UI.
 * Keep live SIRI and GTFS timetable labels visually consistent.
 */

const STREET_ABBREVS: Record<string, string> = {
  av: "Av",
  ave: "Av",
  st: "St",
  blvd: "Blvd",
  bl: "Blvd",
  rd: "Rd",
  dr: "Dr",
  ln: "Ln",
  pl: "Pl",
  ct: "Ct",
  sq: "Sq",
  expy: "Expy",
  expwy: "Expy",
  pkwy: "Pkwy",
  ter: "Ter",
  fdr: "FDR",
  si: "SI",
  tpke: "Tpke",
};

const LOWERCASE_WORDS = new Set(["of", "the", "at", "and", "to", "via", "on", "in"]);
const ROMAN_NUMERAL = /^(?=[ivx]+$)x{0,3}(?:ix|iv|v?i{0,3})$/i;

/** Longest-first phrase fixes drawn from GTFS stop names and SIM headsigns. */
const RAW_PHRASE_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bnon-public\b/gi, ""],
  [/\bsi\s+ep\s+en\s+eb\b/gi, "SI expressway entrance eastbound"],
  [/\bb\.?\s*b\.?\s*t\.?\b/gi, "Brooklyn-Battery Tunnel"],
  [/\bgowanus\s+exp\.?\b/gi, "Gowanus expressway"],
  [/\bgowanus\s+py\b/gi, "Gowanus expressway"],
  [/\bn\.?\s*j\.?\s+tpke\b/gi, "NJ tpke"],
  [/\(\s*n\.?\s*b\.?\s*\)/gi, "(Northbound)"],
  [/\(\s*s\.?\s*b\.?\s*\)/gi, "(Southbound)"],
  [/\(\s*nb\s*\)/gi, "(Northbound)"],
  [/\(\s*sb\s*\)/gi, "(Southbound)"],
  [/\beltngvlle\b/gi, "eltingville"],
  [/\beltvlle\b/gi, "eltingville"],
  [/\btrans\s+ctr\b/gi, "transit center"],
  [/\btransit\s+ctr\b/gi, "transit center"],
  [/\bpt\s+rchmnd\b/gi, "port richmond"],
  [/\brchmnd\b/gi, "richmond"],
  [/\bf\s+cap\b/gi, "father capodanno"],
  [/\bar\s+kill\b/gi, "arthur kill"],
  [/\bblmingdale\b/gi, "bloomingdale"],
  [/\bgfrds\b/gi, "giffords"],
  [/\barden\s+hts\b/gi, "arden heights"],
  [/\bn\s+gannon\b/gi, "north gannon"],
  [/\bvia\s+rich\b/gi, "via richmond"],
  [/\brich\b/gi, "richmond"],
];

function titleWord(word: string, index: number): string {
  const paren = word.match(/^\((.+)\)$/);
  if (paren) {
    return `(${titleWord(paren[1]!, 0)})`;
  }
  const cleaned = word.replace(/^["']+|["']+$/g, "").replace(/\.+$/, "");
  if (!cleaned) return cleaned;
  if (cleaned.includes("-")) {
    return cleaned
      .split("-")
      .map((part, partIndex) => titleWord(part, partIndex === 0 ? index : 1))
      .join("-");
  }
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

/** Strip MTA-internal notes and expand confident abbreviations before title-casing. */
export function normalizeMtaRawLabel(raw: string): string {
  let s = stripQuotes(raw);
  s = s.replace(/\.(?=non-public\b)/gi, " ");
  // Unstick "(N.B.)" / "(northbound)" from the street token so phrase fixes and title-case apply.
  s = s.replace(/(\S)\(/g, "$1 (");
  for (const [pattern, replacement] of RAW_PHRASE_REPLACEMENTS) {
    s = s.replace(pattern, replacement);
  }
  s = s.replace(/\s{2,}/g, " ").replace(/\s+\/\s*/g, " / ").replace(/\/\s+/g, "/ ").trim();
  return s;
}

/** Title-case MTA stop/location strings (6 AV/W 15 ST → 6 Av / W 15 St). */
export function titleCaseMtaLabel(raw: string | null | undefined): string {
  if (!raw?.trim()) return "";
  const normalized = normalizeMtaRawLabel(raw);
  const segments = normalized.split("/").filter((segment) => segment.trim());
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

/** Rider-facing stop or place name (normalization + title case). */
export const formatMtaDisplayName = titleCaseMtaLabel;

const STREET_TYPE_WORD =
  "Av|Ave|St|Blvd|Rd|Dr|Ln|Pl|Ct|Sq|Expy|Pkwy|Ter|FDR|Tpke";

/**
 * Non-breaking spaces so wrapped MTA labels do not leave a short street-type word
 * alone on the next line (for example "6" / "Av").
 */
export function mtaLabelForWrappedDisplay(label: string): string {
  if (!label) return "";
  const nbsp = "\u00A0";
  return label
    .replace(
      new RegExp(`\\b([NSEW])\\s+(\\d+)\\s+(${STREET_TYPE_WORD})\\b`, "gi"),
      `$1${nbsp}$2${nbsp}$3`,
    )
    .replace(
      new RegExp(`(\\d)\\s+(${STREET_TYPE_WORD})\\b`, "gi"),
      `$1${nbsp}$2`,
    )
    .replace(
      new RegExp(`\\b([A-Za-z]+)\\s+(${STREET_TYPE_WORD})\\b(?=\\s*(?:/|$))`, "gi"),
      `$1${nbsp}$2`,
    );
}

/** Readable headsign: MIDTOWN via … 6 AV → Midtown via 6 Av */
export function canonicalHeadsign(raw: string | null | undefined): string {
  if (!raw?.trim()) return "";
  const normalized = normalizeMtaRawLabel(raw);
  const parts = normalized.split(/\s+via\s+/i);
  if (parts.length < 2) return titleCaseMtaLabel(normalized);
  const head = titleCaseMtaLabel(parts[0]);
  const tail = titleCaseMtaLabel(parts[parts.length - 1]);
  return `${head} via ${tail}`;
}

/** Whether two raw MTA headsigns render identically (for collapsing repeated rows). */
export function sameCanonicalHeadsign(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  const left = canonicalHeadsign(a);
  const right = canonicalHeadsign(b);
  return Boolean(left && right && left === right);
}
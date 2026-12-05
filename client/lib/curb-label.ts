import { titleCaseMtaLabel } from "./mta-label";

export type CurbMemberName = { stopId?: string; name: string };

/** Title-cased stop name with a tight slash, e.g. "Broadway/Thomas St". */
export function compactStopName(name: string): string {
  return titleCaseMtaLabel(name).replace(/ \/ /g, "/");
}

function nameKey(name: string): string {
  return name.trim().toUpperCase().replace(/\s+/g, " ").replace(" / ", "/");
}

/**
 * Fine print for a merged curb card.
 * When `titleName` is one member's own name, lists the other names.
 * When the title is the combined name (or omitted), lists every member name.
 */
export function formatCurbIncludesLine(
  members: CurbMemberName[] | undefined,
  titleName?: string,
): string | null {
  if (!members || members.length < 2) return null;
  const titleKey = titleName ? nameKey(titleName) : "";
  const names: string[] = [];
  const seen = new Set<string>();
  for (const member of members) {
    const key = nameKey(member.name);
    if (!key || seen.has(key)) continue;
    if (titleKey && key === titleKey) continue;
    seen.add(key);
    names.push(compactStopName(member.name));
  }
  if (!names.length) return null;
  return `Includes ${names.join(", ")}`;
}

/** Card or page title: the preferred stop's own name, otherwise the combined name. */
export function curbDisplayName(
  combinedName: string,
  members: CurbMemberName[] | undefined,
  preferredStopId?: string,
): string {
  if (preferredStopId && members?.length) {
    const match = members.find((m) => m.stopId === preferredStopId);
    if (match) return match.name;
  }
  return combinedName;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** YYYYMMDD as a calendar date, without shifting the day across time zones. */
export function scheduleThroughLabel(ymd: string | null | undefined): string | null {
  if (!ymd || !/^\d{8}$/.test(ymd)) return null;
  const month = MONTHS[Number(ymd.slice(4, 6)) - 1];
  const day = Number(ymd.slice(6, 8));
  if (!month || day < 1 || day > 31) return null;
  return `${month} ${day}, ${ymd.slice(0, 4)}`;
}

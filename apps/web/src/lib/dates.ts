import { addDays, londonDateStr } from "./tz";

function utcNoon(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

/** "Thursday 17 September", with the year only when it isn't this year. */
export function formatLongDate(dateStr: string, today = londonDateStr()): string {
  const sameYear = dateStr.slice(0, 4) === today.slice(0, 4);
  return utcNoon(dateStr).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

/** "Thu 17 Sep". */
export function formatShortDate(dateStr: string): string {
  return utcNoon(dateStr).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

/** "Today", "Tomorrow", "Yesterday", or null for any other date. */
export function relativeDayLabel(dateStr: string, today = londonDateStr()): string | null {
  if (dateStr === today) return "Today";
  if (dateStr === addDays(today, 1)) return "Tomorrow";
  if (dateStr === addDays(today, -1)) return "Yesterday";
  return null;
}

/** "15 – 21 Sept" or "29 Sept – 5 Oct" for the 7 days starting at `monday`. */
export function formatWeekRange(monday: string): string {
  const sunday = addDays(monday, 6);
  const day = (d: string) => utcNoon(d).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric" });
  const dayMonth = (d: string) =>
    utcNoon(d).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });
  return monday.slice(0, 7) === sunday.slice(0, 7)
    ? `${day(monday)} – ${dayMonth(sunday)}`
    : `${dayMonth(monday)} – ${dayMonth(sunday)}`;
}

/** Monday of the week containing the date. */
export function startOfWeek(dateStr: string): string {
  const weekday = utcNoon(dateStr).getUTCDay(); // 0 = Sunday
  return addDays(dateStr, weekday === 0 ? -6 : 1 - weekday);
}

const LONDON = "Europe/London";

export function londonDateStr(d: Date = new Date()): string {
  return d.toLocaleDateString("en-CA", { timeZone: LONDON });
}

/**
 * Parse an API timestamp as UTC. Older API builds send "2026-08-22T06:00:00"
 * with no offset, which `new Date` would read as the browser's local time and
 * shift every block by the viewer's UTC offset.
 */
export function parseUtc(iso: string): Date {
  const hasOffset = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso);
  return new Date(hasOffset || !iso.includes("T") ? iso : `${iso}Z`);
}

/** London calendar date (YYYY-MM-DD) that a UTC instant falls on. */
export function londonDateOf(iso: string): string {
  return londonDateStr(parseUtc(iso));
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, day] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, day + days));
  return dt.toISOString().slice(0, 10);
}

/** Monday of the ISO week that contains `dateStr` (calendar date, not a timezone shift). */
export function startOfIsoWeek(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const sinceMonday = (weekday + 6) % 7;
  return addDays(dateStr, -sinceMonday);
}

/**
 * Dates shown in the schedule. One day, a 3-day window centered on the anchor,
 * or the Monday–Sunday week that contains it.
 */
export function visibleDates(anchor: string, count: number): string[] {
  if (count >= 7) {
    const start = startOfIsoWeek(anchor);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }
  if (count === 3) {
    return [addDays(anchor, -1), anchor, addDays(anchor, 1)];
  }
  return [anchor];
}

export function formatTimeLondon(iso: string): string {
  return parseUtc(iso).toLocaleTimeString("en-GB", {
    timeZone: LONDON,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}

const minuteFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: LONDON,
  hour: "numeric",
  minute: "numeric",
  // h23, not hour12:false: some engines render midnight as "24" with the latter.
  hourCycle: "h23",
});

export function minutesFromMidnightLondon(iso: string): number {
  const parts = minuteFormatter.formatToParts(parseUtc(iso));
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return (hour % 24) * 60 + minute;
}

function dayDiff(fromDay: string, toDay: string): number {
  const [ay, am, ad] = fromDay.split("-").map(Number);
  const [by, bm, bd] = toDay.split("-").map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

/** Minutes from midnight of `day` in London. A timestamp on the next date is 1440+. */
export function minutesOnDay(iso: string, day: string): number {
  const mins = minutesFromMidnightLondon(iso);
  return mins + dayDiff(day, londonDateOf(iso)) * 1440;
}

/** London wall-clock minutes on a date → UTC ISO string (DST-aware). */
export function utcFromLondonMinutes(dateStr: string, minutes: number): string {
  const [y, mo, d] = dateStr.split("-").map(Number);
  // Allow end-of-day (1440) and other overflow to land on the right London date.
  const extraDays = Math.floor(minutes / 1440);
  const minOfDay = minutes - extraDays * 1440;
  const civil = new Date(Date.UTC(y, mo - 1, d + extraDays));
  const civilStr = civil.toISOString().slice(0, 10);
  const [yy, mm, dd] = civilStr.split("-").map(Number);
  const h = Math.floor(minOfDay / 60);
  const mi = minOfDay % 60;
  for (let offset = -2; offset <= 2; offset++) {
    const candidate = new Date(Date.UTC(yy, mm - 1, dd, h - offset, mi, 0));
    const iso = candidate.toISOString();
    if (minutesFromMidnightLondon(iso) === minOfDay && londonDateStr(candidate) === civilStr) {
      return iso;
    }
  }
  return new Date(Date.UTC(yy, mm - 1, dd, h, mi, 0)).toISOString();
}

export function nowUtcIso(): string {
  return new Date().toISOString();
}

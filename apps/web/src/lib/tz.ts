const LONDON = "Europe/London";

export function londonDateStr(d: Date = new Date()): string {
  return d.toLocaleDateString("en-CA", { timeZone: LONDON });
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

export function parseUtc(iso: string): Date {
  return new Date(iso);
}

export function formatTimeLondon(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", {
    timeZone: LONDON,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function minutesFromMidnightLondon(iso: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: LONDON,
    hour: "numeric",
    minute: "numeric",
    hour12: false,
  }).formatToParts(new Date(iso));
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return hour * 60 + minute;
}

function dayDiff(fromDay: string, toDay: string): number {
  const [ay, am, ad] = fromDay.split("-").map(Number);
  const [by, bm, bd] = toDay.split("-").map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

/** Minutes from midnight of `day` in London. A timestamp on the next date is 1440+. */
export function minutesOnDay(iso: string, day: string): number {
  const mins = minutesFromMidnightLondon(iso);
  return mins + dayDiff(day, londonDateStr(new Date(iso))) * 1440;
}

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

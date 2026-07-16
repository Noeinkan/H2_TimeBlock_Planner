const LONDON = "Europe/London";

export function londonDateStr(d: Date = new Date()): string {
  return d.toLocaleDateString("en-CA", { timeZone: LONDON });
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, day] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, day + days));
  return dt.toISOString().slice(0, 10);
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

export function utcFromLondonMinutes(dateStr: string, minutes: number): string {
  const [y, mo, d] = dateStr.split("-").map(Number);
  const h = Math.floor(minutes / 60);
  const mi = minutes % 60;
  for (let offset = -2; offset <= 2; offset++) {
    const candidate = new Date(Date.UTC(y, mo - 1, d, h - offset, mi, 0));
    if (minutesFromMidnightLondon(candidate.toISOString()) === minutes) {
      return candidate.toISOString();
    }
  }
  return new Date(Date.UTC(y, mo - 1, d, h, mi, 0)).toISOString();
}

export function nowUtcIso(): string {
  return new Date().toISOString();
}

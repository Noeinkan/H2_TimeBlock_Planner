export const SLOT_MINUTES = 15;

export function snapMinutes(minutes: number): number {
  return Math.round(minutes / SLOT_MINUTES) * SLOT_MINUTES;
}

export function snapDelta(deltaMinutes: number): number {
  return Math.round(deltaMinutes / SLOT_MINUTES) * SLOT_MINUTES;
}

export function pxPerMinute(gridHeightPx: number, startHour: number, endHour: number): number {
  const totalMinutes = (endHour - startHour) * 60;
  return gridHeightPx / totalMinutes;
}

export function minutesToY(minutes: number, startHour: number, pxPerMin: number): number {
  return (minutes - startHour * 60) * pxPerMin;
}

export function yToMinutes(y: number, startHour: number, pxPerMin: number): number {
  return snapMinutes(startHour * 60 + y / pxPerMin);
}

/** Map a pointer x to a day column. Falls back when the row has not been measured. */
export function dayIndexFromClientX(
  clientX: number,
  left: number,
  width: number,
  dayCount: number,
  fallback: number
): number {
  if (!Number.isFinite(clientX) || !Number.isFinite(width) || width <= 0 || dayCount <= 0) {
    return fallback;
  }
  const raw = Math.floor((clientX - left) / (width / dayCount));
  if (!Number.isFinite(raw)) return fallback;
  return Math.max(0, Math.min(dayCount - 1, raw));
}

/** Shift a block so the whole duration stays inside the visible hour range. */
export function clampMove(
  start: number,
  end: number,
  minM: number,
  maxM: number
): [number, number] {
  const dur = Math.max(SLOT_MINUTES, end - start);
  const span = Math.min(dur, Math.max(SLOT_MINUTES, maxM - minM));
  let s = start;
  if (s < minM) s = minM;
  if (s + span > maxM) s = maxM - span;
  return [s, s + span];
}

/** Keep a resized interval on the grid and at least one slot long. */
export function clampResize(
  start: number,
  end: number,
  minM: number,
  maxM: number
): [number, number] {
  const s = Math.min(Math.max(start, minM), maxM - SLOT_MINUTES);
  let e = Math.max(Math.min(end, maxM), s + SLOT_MINUTES);
  if (e > maxM) e = maxM;
  return [s, e];
}

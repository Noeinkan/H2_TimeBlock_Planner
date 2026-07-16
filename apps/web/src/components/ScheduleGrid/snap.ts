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

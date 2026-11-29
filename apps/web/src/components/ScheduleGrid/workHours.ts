/** Working day shown in the calendar grids: before 09:00 and from 18:00 on is out of hours. */
export const WORK_START_MIN = 9 * 60;
export const WORK_END_MIN = 18 * 60;

export interface MinuteRange {
  start: number;
  end: number;
}

/**
 * The out-of-hours stretches inside the visible range [fromMin, toMin], in
 * minutes from midnight. Empty when the grid shows working hours only.
 */
export function offHoursBands(fromMin: number, toMin: number): MinuteRange[] {
  const bands: MinuteRange[] = [];
  const morningEnd = Math.min(WORK_START_MIN, toMin);
  if (fromMin < morningEnd) bands.push({ start: fromMin, end: morningEnd });
  const eveningStart = Math.max(WORK_END_MIN, fromMin);
  if (eveningStart < toMin) bands.push({ start: eveningStart, end: toMin });
  return bands;
}

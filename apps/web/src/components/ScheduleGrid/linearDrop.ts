import { dayIndexFromClientX, snapMinutes } from "./snap";

export interface DropSlot {
  date: string;
  startMin: number;
}

/** Map a pointer over the day columns to a snapped start minute. */
export function slotFromClientPoint(args: {
  clientX: number;
  clientY: number;
  left: number;
  top: number;
  width: number;
  height: number;
  dates: string[];
  startHour: number;
  endHour: number;
  pxPerMin: number;
  durationMin?: number;
}): DropSlot | null {
  const {
    clientX,
    clientY,
    left,
    top,
    width,
    height,
    dates,
    startHour,
    endHour,
    pxPerMin,
    durationMin = 60,
  } = args;
  if (!dates.length || width <= 0 || height <= 0 || pxPerMin <= 0) return null;
  if (clientX < left || clientX > left + width || clientY < top || clientY > top + height) {
    return null;
  }
  const index = dayIndexFromClientX(clientX, left, width, dates.length, 0);
  const minM = startHour * 60;
  const maxM = endHour * 60;
  let minutes = snapMinutes(minM + (clientY - top) / pxPerMin);
  if (minutes < minM) minutes = minM;
  if (minutes + durationMin > maxM) {
    minutes = Math.max(minM, maxM - durationMin);
  }
  minutes = snapMinutes(minutes);
  if (minutes + 15 > maxM) return null;
  return { date: dates[index], startMin: minutes };
}

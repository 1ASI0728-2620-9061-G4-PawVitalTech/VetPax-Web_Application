import { OpeningHours } from './clinic.models';

const ENGLISH = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export interface DayBreak {
  start: string; // HH:mm
  end: string; // HH:mm
}

export function dayIndexOf(day: number | string): number {
  if (typeof day === 'number') return day;
  const byName = ENGLISH.indexOf(day);
  return byName >= 0 ? byName : Number(day);
}

const hhmm = (v: string) => (v ?? '').slice(0, 5);

/** Rangos de atención de un día (0 = domingo), ordenados. */
export function dayRanges(hours: OpeningHours[] | null | undefined, day: number): { open: string; close: string }[] {
  return (hours ?? [])
    .filter((h) => dayIndexOf(h.dayOfWeek) === day)
    .map((h) => ({ open: hhmm(h.openTime), close: hhmm(h.closeTime) }))
    .sort((a, b) => a.open.localeCompare(b.open));
}

/** El refrigerio es el hueco entre dos rangos consecutivos del mismo día. */
export function dayBreaks(hours: OpeningHours[] | null | undefined, day: number): DayBreak[] {
  const ranges = dayRanges(hours, day);
  const out: DayBreak[] = [];
  for (let i = 1; i < ranges.length; i++) {
    if (ranges[i - 1].close < ranges[i].open) out.push({ start: ranges[i - 1].close, end: ranges[i].open });
  }
  return out;
}

export function toMinutes(value: string): number {
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
}

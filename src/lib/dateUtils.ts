import type { Dispatch } from '../types/fleet';

export const EVENT_COLORS = [
  'bg-cyan-600',
  'bg-blue-600',
  'bg-indigo-600',
  'bg-violet-600',
  'bg-fuchsia-600',
] as const;

export const HOUR_OPTIONS: string[] = Array.from({ length: 24 }, (_, i) =>
  String(i).padStart(2, '0')
);

export function formatLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayString(): string {
  return formatLocalDate(new Date());
}

export function getCurrentMonthString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function formatClockString(now: Date): string {
  const datePart = formatLocalDate(now);
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${datePart} ${hh}:${mm}`;
}

export function formatClockParts(now: Date): { date: string; time: string } {
  const date = formatLocalDate(now);
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return { date, time: `${hh}:${mm}:${ss}` };
}

export function shiftDateString(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return getTodayString();
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  return formatLocalDate(dt);
}

export function calculateDispatchHours(startHour: string, endHour: string): number {
  const sh = Number(startHour);
  const eh = Number(endHour);
  let diff = eh - sh;
  if (diff <= 0) diff += 24;
  return diff;
}

export function parseLocalDateTime(
  value?: string,
  fallbackDate?: string
): Date | null {
  if (!value) return null;
  const trimmed = value.trim();
  const fullMatch = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})[\sT](\d{2}):(\d{2})/
  );
  if (fullMatch) {
    const [, y, mo, d, h, mi] = fullMatch;
    return new Date(
      Number(y),
      Number(mo) - 1,
      Number(d),
      Number(h),
      Number(mi),
      0,
      0
    );
  }
  const timeMatch = trimmed.match(/^(\d{2}):(\d{2})$/);
  if (timeMatch && fallbackDate) {
    const dParts = fallbackDate.split('-').map(Number);
    if (dParts.length === 3 && !dParts.some(Number.isNaN)) {
      return new Date(
        dParts[0],
        dParts[1] - 1,
        dParts[2],
        Number(timeMatch[1]),
        Number(timeMatch[2]),
        0,
        0
      );
    }
  }
  return null;
}

export interface ActualDurationResult {
  totalMinutes: number;
  label: string;
  hoursText: string;
  isInvalid: boolean;
}

export function calculateActualDuration(
  departedAt?: string,
  arrivedAt?: string,
  fallbackDate?: string
): ActualDurationResult | null {
  const start = parseLocalDateTime(departedAt, fallbackDate);
  const end = parseLocalDateTime(arrivedAt, fallbackDate);
  if (!start || !end) return null;

  const totalMinutes = Math.round((end.getTime() - start.getTime()) / 60000);
  if (totalMinutes < 0) {
    return {
      totalMinutes,
      label: '時間異常',
      hoursText: '',
      isInvalid: true,
    };
  }

  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  const label =
    hrs > 0
      ? mins > 0
        ? `${hrs}小時${mins}分`
        : `${hrs}小時`
      : `${mins}分`;

  return {
    totalMinutes,
    label,
    hoursText: `${(totalMinutes / 60).toFixed(1)}h`,
    isInvalid: false,
  };
}

export function getNextHourString(startHour: string): string {
  const startH = parseInt(startHour, 10);
  if (Number.isNaN(startH)) return '10';
  return String((startH + 1) % 24).padStart(2, '0');
}

export function hasDispatchConflict(
  dispatches: Dispatch[],
  params: {
    date: string;
    vehicleId: string;
    startHour: string;
    endHour: string;
    excludeId?: string | null;
  }
): boolean {
  const numSh = parseInt(params.startHour, 10);
  let numEh = parseInt(params.endHour, 10);
  if (numEh <= numSh) numEh += 24;

  return dispatches.some((d) => {
    if (params.excludeId && d.id === params.excludeId) return false;
    if (d.date !== params.date || d.vehicleId !== params.vehicleId) return false;

    const existingSh = parseInt((d.startTime || '00:00').split(':')[0], 10);
    let existingEh = parseInt((d.endTime || '01:00').split(':')[0], 10);
    if (existingEh <= existingSh) existingEh += 24;

    return Math.max(numSh, existingSh) < Math.min(numEh, existingEh);
  });
}

export type DispatchLiveStatus = 'active' | 'upcoming' | 'completed' | null;

export function getDispatchLiveStatus(
  date: string,
  startTime: string,
  endTime: string,
  now: Date = new Date()
): DispatchLiveStatus {
  const todayStr = formatLocalDate(now);
  if (date !== todayStr) return null;

  const currentHour = now.getHours();
  const sh = parseInt((startTime || '00:00').split(':')[0], 10);
  let eh = parseInt((endTime || '01:00').split(':')[0], 10);
  if (eh <= sh) eh += 24;

  if (currentHour >= sh && currentHour < eh) return 'active';
  if (currentHour < sh) return 'upcoming';
  return 'completed';
}

/**
 * Map legacy Tailwind background classes stored in Firestore to safe inline/badge styles
 */
export function resolveDispatchAccent(colorClass?: string): {
  bar: string;
  chip: string;
} {
  switch (colorClass) {
    case 'bg-cyan-600':
      return {
        bar: 'bg-sky-600',
        chip: 'bg-sky-600 hover:bg-sky-700 text-white',
      };
    case 'bg-blue-600':
      return {
        bar: 'bg-blue-600',
        chip: 'bg-blue-600 hover:bg-blue-700 text-white',
      };
    case 'bg-indigo-600':
      return {
        bar: 'bg-indigo-600',
        chip: 'bg-indigo-600 hover:bg-indigo-700 text-white',
      };
    case 'bg-violet-600':
      return {
        bar: 'bg-violet-600',
        chip: 'bg-violet-600 hover:bg-violet-700 text-white',
      };
    case 'bg-fuchsia-600':
      return {
        bar: 'bg-fuchsia-600',
        chip: 'bg-fuchsia-600 hover:bg-fuchsia-700 text-white',
      };
    default:
      return {
        bar: 'bg-blue-600',
        chip: 'bg-blue-600 hover:bg-blue-700 text-white',
      };
  }
}

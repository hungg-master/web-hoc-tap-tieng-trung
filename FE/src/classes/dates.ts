export type View = 'day' | 'week' | 'month';
const dayMs = 86_400_000;
const offsetMs = 25_200_000;

export type WeeklySlot = { weekdays: number[]; startTime: string; endTime: string };
export const weekDays = [
  [1, 'T2'],
  [2, 'T3'],
  [3, 'T4'],
  [4, 'T5'],
  [5, 'T6'],
  [6, 'T7'],
  [0, 'CN'],
] as const;

export function courseTiming(from: string, to: string, schedule?: WeeklySlot[]) {
  return {
    startAt: from ? from + 'T00:00:00+07:00' : null,
    endAt: to ? to + 'T23:59:59.999+07:00' : null,
    ...(schedule && { schedule }),
  };
}

export function scheduleIssue({ startAt, endAt, schedule }: ReturnType<typeof courseTiming>) {
  if (!schedule) return '';
  if (!startAt || !endAt) return 'Chọn ngày bắt đầu và ngày kết thúc để kiểm tra lịch.';
  if (startAt > endAt) return 'Ngày kết thúc phải từ ngày bắt đầu trở đi.';
  for (const [i, slot] of schedule.entries()) {
    const label = schedule.length > 1 ? ' cho khung ' + (i + 1) : '';
    if (!slot.weekdays.length) return 'Chọn ít nhất một thứ trong tuần' + label + '.';
    if (!slot.startTime || !slot.endTime) return 'Điền đủ giờ học' + label + '.';
    if (slot.startTime >= slot.endTime) return 'Chọn giờ kết thúc sau giờ bắt đầu' + label + '.';
  }
  return '';
}

export function localInput(iso: string) {
  return new Date(Date.parse(iso) + offsetMs).toISOString().slice(0, 16);
}
export function vietnamInstant(value: string) {
  return Date.parse(value + ':00+07:00');
}
export function weekday(date: string) {
  return new Date(date + 'T00:00:00Z').getUTCDay();
}
export function scheduleDay(requested: string | undefined, today: string) {
  if (!requested || requested < '1900-01-01' || requested > '9999-11-30') return today;
  const time = Date.parse(requested + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === requested
    ? requested
    : today;
}
export function shiftEnd(start: string, end: string, nextStart: string) {
  const duration = vietnamInstant(end) - vietnamInstant(start);
  if (!nextStart) return end;
  const next = vietnamInstant(nextStart) + (duration > 0 ? duration : 90 * 60_000);
  return Number.isFinite(next) ? localInput(new Date(next).toISOString()) : end;
}
export function navigate(date: string, direction: number, view: View) {
  const current = new Date(date + 'T00:00:00Z');
  if (view === 'month') {
    const targetMonth = current.getUTCMonth() + direction;
    const year = current.getUTCFullYear();
    const maxDay = new Date(Date.UTC(year, targetMonth + 1, 0)).getUTCDate();
    return new Date(Date.UTC(year, targetMonth, Math.min(maxDay, current.getUTCDate())))
      .toISOString()
      .slice(0, 10);
  }
  return new Date(+current + direction * dayMs * (view === 'week' ? 7 : 1)).toISOString().slice(0, 10);
}
export function calendarPeriod(date: string, view: View) {
  if (view === 'week') {
    const monday = navigate(date, -((weekday(date) + 6) % 7), 'day');
    return { from: monday, to: navigate(monday, 6, 'day') };
  }
  if (view === 'month') {
    const first = date.slice(0, 7) + '-01';
    return { from: first, to: navigate(navigate(first, 1, 'month'), -1, 'day') };
  }
  return { from: date, to: date };
}
export function defaultLesson(
  rows: { id: string; startAt: string; endAt: string }[],
  requested: string,
  now: number,
) {
  if (requested && rows.some((row) => row.id === requested)) return requested;
  return (rows.find((row) => Date.parse(row.endAt) > now) ?? rows.at(-1))?.id ?? '';
}

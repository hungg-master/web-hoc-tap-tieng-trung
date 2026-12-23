import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

const day = 86_400_000;
const offset = 7 * 3_600_000;

export function joinStatus(approval: boolean, previous?: string) {
  if (previous === 'active') return 'active';
  return approval || previous ? 'pending' : 'active';
}

function midnight(date: string) {
  const time = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date)
    throw new BadRequestException('Ngày không hợp lệ.');
  return time - offset;
}

export function dateRange(from: string, to: string) {
  const gte = new Date(midnight(from));
  const lt = new Date(midnight(to) + day);
  if (gte >= lt) throw new BadRequestException('Ngày kết thúc phải từ ngày bắt đầu trở đi.');
  return { gte, lt };
}

type Interval = { startAt: Date; endAt: Date; cancelled?: boolean };
function checkDuration(row: Interval) {
  const duration = +row.endAt - +row.startAt;
  if (!(duration > 0 && duration <= day))
    throw new BadRequestException('Buổi học phải có thời lượng trên 0 và tối đa 24 giờ.');
  return duration;
}

export function planWeekly(row: Interval, repeatUntil?: string, weekdays?: number[]) {
  const duration = checkDuration(row);
  const first = +row.startAt;
  const last = repeatUntil ? midnight(repeatUntil) + day - 1 : first;
  if (last < first || last - first > 732 * day)
    throw new BadRequestException('Chọn ngày kết thúc từ buổi học đầu tiên đến tối đa 2 năm sau.');
  const firstWeekday = new Date(first + offset).getUTCDay();
  const selected = new Set(weekdays ?? [firstWeekday]);
  if (!selected.has(firstWeekday))
    throw new BadRequestException('Lịch lặp phải bao gồm thứ của buổi đầu tiên.');
  const rows = [];
  for (let t = first; t <= last; t += day) {
    if (selected.has(new Date(t + offset).getUTCDay()))
      rows.push({ startAt: new Date(t), endAt: new Date(t + duration) });
  }
  return rows;
}

type WeeklySlot = { weekdays: number[]; startTime: string; endTime: string };
const localDate = (time: Date) => new Date(+time + offset).toISOString().slice(0, 10);

export function planCourse(
  course: { startAt?: Date | null; endAt?: Date | null },
  schedule: WeeklySlot[],
) {
  if (!course.startAt || !course.endAt)
    throw new BadRequestException('Chọn ngày bắt đầu và ngày kết thúc để xếp lịch học.');
  const until = localDate(course.endAt);
  const range = dateRange(localDate(course.startAt), until);
  if (+range.lt - +range.gte > 732 * day)
    throw new BadRequestException('Lịch học hằng tuần kéo dài tối đa 2 năm.');
  const firstDay = new Date(+range.gte + offset).getUTCDay();
  const rows = schedule.flatMap(({ weekdays, startTime, endTime }, index) => {
    if (startTime >= endTime)
      throw new BadRequestException('Khung ' + (index + 1) + ' cần có giờ kết thúc sau giờ bắt đầu.');
    // Keep each weekday independent when editing this and following lessons.
    const lessons = [...new Set(weekdays)].flatMap((weekday) => {
      const first = new Date(+range.gte + ((weekday - firstDay + 7) % 7) * day);
      if (first >= range.lt) return [];
      const date = localDate(first);
      const times = planWeekly(
        {
          startAt: new Date(date + 'T' + startTime + ':00+07:00'),
          endAt: new Date(date + 'T' + endTime + ':00+07:00'),
        },
        until,
      );
      const seriesId = times.length > 1 ? randomUUID() : null;
      return times.map((time) => ({ ...time, seriesId }));
    });
    if (!lessons.length)
      throw new BadRequestException(
        'Khung ' + (index + 1) + ' không có buổi nào trong khoảng ngày đã chọn.',
      );
    return lessons;
  });
  rows.sort((a, b) => +a.startAt - +b.startAt);
  const clash = rows.find((row, i) => i > 0 && overlaps(rows[i - 1], row));
  if (clash)
    throw new BadRequestException(
      'Các khung giờ của lớp mới bị trùng vào ngày ' +
        localDate(clash.startAt).split('-').reverse().join('/') +
        '. Hãy điều chỉnh giờ học.',
    );
  return rows;
}

type Occurrence = Interval & { id: string; seriesId: string | null };
export function revise<T extends Occurrence>(
  group: T[],
  anchor: T,
  change: Partial<Interval>,
  scope: 'one' | 'future',
) {
  const next = { ...anchor, ...change };
  const duration = checkDuration(next);
  const shift = +next.startAt - +anchor.startAt;
  return group
    .filter(
      (row) =>
        row.id === anchor.id ||
        (scope === 'future' &&
          anchor.seriesId &&
          row.seriesId === anchor.seriesId &&
          row.startAt >= anchor.startAt),
    )
    .map((row) => {
      const start = +row.startAt + shift;
      return { ...row, ...change, startAt: new Date(start), endAt: new Date(start + duration) };
    });
}

export function overlaps(a: Interval, b: Interval) {
  return !a.cancelled && !b.cancelled && a.startAt < b.endAt && a.endAt > b.startAt;
}

export function validRoster(roster: string[], requested: string[]) {
  const allowed = new Set(roster);
  return new Set(requested).size === requested.length && requested.every((id) => allowed.has(id));
}

export function summarize(
  studentIds: string[],
  lessons: { id: string; cancelled: boolean }[],
  records: { userId: string; lessonId: string; status: string }[],
) {
  const available = new Set(lessons.filter((row) => !row.cancelled).map((row) => row.id));
  const totals = new Map(
    studentIds.map((userId) => [
      userId,
      { userId, present: 0, late: 0, excused: 0, absent: 0, unmarked: available.size },
    ]),
  );
  for (const { userId, lessonId, status } of records) {
    const values = totals.get(userId);
    if (!values || !available.has(lessonId)) continue;
    if (status === 'present' || status === 'late' || status === 'excused' || status === 'absent') {
      values[status]++;
      values.unmarked--;
    }
  }
  return [...totals.values()];
}

import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

const dateTime = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
const id = z.string().trim().min(1).max(128);
const name = z.string().trim().min(1).max(180);
const place = z.string().trim().max(1024).optional();
const date = z.iso.date();
const weekdays = z.array(z.int().min(0).max(6)).min(1).max(7);
const clock = z.iso.time({ precision: -1 });
const schedule = z
  .array(z.strictObject({ weekdays, startTime: clock, endTime: clock }))
  .min(1)
  .max(28);
export const scheduleInput = z.strictObject({ startAt: dateTime, endAt: dateTime, schedule });

const courseFields = z.strictObject({
  name,
  place,
  level: z.string().trim().max(80).optional(),
  description: z.string().trim().max(4000).optional(),
  mode: z.enum(['online', 'offline', 'hybrid']).optional(),
  startAt: dateTime.nullable().optional(),
  endAt: dateTime.nullable().optional(),
  approval: z.boolean().optional(),
});

export const courseInput = courseFields.extend({ schedule: schedule.optional() });
export const coursePatch = courseFields.partial().extend({ archived: z.boolean().optional() });
export const joinInput = z.strictObject({ code: z.string().trim().min(1).max(100).toUpperCase() });
export const memberInput = z.strictObject({
  userId: id,
  status: z.enum(['active', 'removed', 'denied']),
});
export const periodInput = z.object({
  courseId: id.optional(),
  from: date.optional(),
  to: date.optional(),
});
export const lessonInput = z.strictObject({
  title: name,
  place,
  startAt: dateTime,
  endAt: dateTime,
  repeatUntil: date.optional(),
  weekdays: weekdays.optional(),
  allowOverlap: z.boolean().optional(),
});
export const lessonPatch = lessonInput
  .omit({ repeatUntil: true, weekdays: true })
  .partial()
  .extend({ scope: z.enum(['one', 'future']).default('one'), cancelled: z.boolean().optional() });
export const recordInput = z.strictObject({
  records: z
    .array(
      z.strictObject({
        userId: id,
        status: z.enum(['present', 'late', 'excused', 'absent']).nullable(),
        note: z.string().trim().max(1000).default(''),
      }),
    )
    .min(1)
    .max(2000),
});

const labels: Record<string, string> = {
  name: 'tên lớp',
  title: 'tên buổi học',
  startAt: 'thời gian bắt đầu',
  endAt: 'thời gian kết thúc',
  from: 'ngày bắt đầu',
  to: 'ngày kết thúc',
  place: 'địa điểm',
  repeatUntil: 'ngày kết thúc lặp',
  weekdays: 'thứ trong tuần',
  schedule: 'thứ và giờ học hằng tuần',
  description: 'mô tả',
  level: 'trình độ',
  records: 'dữ liệu điểm danh',
  code: 'mã lớp',
};
export function parseInput<T extends z.ZodType>(schema: T, payload: unknown): z.output<T> {
  const result = schema.safeParse(payload);
  if (!result.success) {
    const field = String(result.error.issues[0]?.path[0]);
    throw new BadRequestException(
      'Vui lòng kiểm tra lại ' + (labels[field] ?? 'thông tin đã nhập') + '.',
    );
  }
  return result.data;
}

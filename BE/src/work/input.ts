import { z } from 'zod';

const id = z.string().trim().min(1).max(128);
const ids = z
  .array(id)
  .min(1)
  .refine((v) => new Set(v).size === v.length);
const fileIds = z
  .array(id)
  .max(20)
  .refine((v) => new Set(v).size === v.length)
  .default([]);
const title = z.string().trim().min(1).max(200);
const label = z.string().trim().max(120).default('');
const comment = z.string().trim().max(5000).default('');
const dueAt = z.iso
  .datetime({ offset: true })
  .transform((value) => new Date(value))
  .pipe(z.date());

export const material = z
  .object({
    title,
    courseIds: ids,
    fileIds,
    lesson: label,
    folder: label,
    note: comment,
    link: z.union([z.literal(''), z.httpUrl().max(2048)]).default(''),
    hidden: z.boolean().default(false),
  })
  .refine((v) => Boolean(v.link || v.fileIds.length));

export const assignment = z.object({
  courseId: id,
  userIds: ids.optional(),
  title,
  dueAt,
  fileIds,
  kind: z.enum(['text', 'file', 'photo', 'audio']),
  category: z.enum(['Bài tập', 'Kiểm tra', 'Giữa kỳ', 'Cuối kỳ']).default('Bài tập'),
  instructions: z.string().trim().max(20000).default(''),
  allowLate: z.boolean().default(false),
});

export const response = z.object({ answer: z.string().trim().max(30000).default(''), fileIds });
export const evaluation = z.object({
  score: z.number().min(0).max(10),
  comment,
  publish: z.boolean().default(false),
  reason: comment,
});
export const redo = z.object({ dueAt, comment });

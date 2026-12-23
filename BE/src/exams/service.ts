import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Prisma, ExamAssignment, ExamAttempt } from '@prisma/client';
import { z } from 'zod';
import { db, fileAccess, User, recordGrade } from '../core';
import { Answer, autoMark, canReveal, finalScore, gradeStatus, scale, Question } from './rules';

export type Tx = Prisma.TransactionClient;
export const source = 'exam';
export const bad = (s: string): never => {
  throw new BadRequestException(s);
};
export function read<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new BadRequestException(
      'Dữ liệu chưa hợp lệ. Vui lòng kiểm tra ' +
        (result.error.issues[0].path.join('.') || 'các trường') +
        '.',
    );
  return result.data;
}
export function required<T>(item: T | null | undefined): T {
  if (!item) throw new NotFoundException('Không tìm thấy bài kiểm tra.');
  return item;
}
export async function attachments(user: User, questions: Question[]) {
  const ids = [...new Set(questions.flatMap((q) => [q.imageId, q.audioId]).filter(Boolean))];
  if (ids.length) {
    await fileAccess(user, ids);
    const uploads = await db.upload.findMany({ where: { id: { in: ids } } });
    const files = new Map(uploads.map((f) => [f.id, f.mime]));
    if (
      questions.some(
        (q) =>
          (q.audioId && !files.get(q.audioId)?.startsWith('audio/')) ||
          (q.imageId && !files.get(q.imageId)?.startsWith('image/')),
      )
    )
      bad('Tệp âm thanh hoặc hình ảnh không đúng định dạng.');
  }
  return ids;
}
export const rosterKey = (sourceId: string, userId: string) => ({ source, sourceId, userId });
export async function lockSeat(tx: Tx, assignmentId: string, userId: string) {
  // Starts, timer, saves and manual publication serialize per student and assignment.
  await tx.$queryRaw`SELECT "id" FROM "Grade" WHERE "source" = 'exam' AND "sourceId" = ${assignmentId} AND "userId" = ${userId} FOR UPDATE`;
  const grade = await tx.grade.findUnique({
    where: { source_sourceId_userId: rosterKey(assignmentId, userId) },
  });
  if (!grade || grade.status === 'exempt') throw new ForbiddenException('Bạn không được giao đề này.');
  return grade;
}
export async function candidate(tx: Tx, user: User, courseId: string) {
  const current = await tx.member.findFirst({
    where: { courseId, userId: user.id, status: 'active', course: { archived: false } },
  });
  if (user.role !== 'student' || !current)
    throw new ForbiddenException('Bạn không có quyền làm bài trong lớp này.');
}
export function gradeData(a: ExamAssignment, userId: string) {
  return {
    source: 'exam' as const,
    sourceId: a.id,
    courseId: a.courseId,
    title: a.title,
    category: a.category,
    userId,
    dueAt: a.closesAt,
  };
}
export async function refreshGrade(tx: Tx, a: ExamAssignment, userId: string, now: Date) {
  const rows = await tx.examAttempt.findMany({
    where: { assignmentId: a.id, userId, state: 'submitted' },
    orderBy: { number: 'asc' },
  });
  if (!rows.length) return;
  const score = finalScore(
    a.policy,
    rows.map((row) => row.score),
    a.limit,
    now >= a.closesAt,
  );
  const selected = a.policy === 'best' ? rows.find((r) => r.score === score) : rows.at(-1);
  const comment =
    a.policy === 'average'
      ? rows
          .filter((r) => r.comment)
          .map((r) => 'Lượt ' + r.number + ' · ' + r.comment)
          .join('\n')
      : selected?.comment || '';
  await recordGrade(
    {
      ...gradeData(a, userId),
      status: gradeStatus(
        a.policy,
        rows.map((row) => row.score),
        score,
      ),
      score,
      comment,
    },
    tx,
  );
}
export async function finish(
  tx: Tx,
  a: ExamAssignment,
  attempt: ExamAttempt,
  questions: Question[],
  now: Date,
) {
  if (attempt.state !== 'active') return;
  const answers = attempt.answers as Answer[];
  const marks = questions.map((q, i) => autoMark(q, answers[i]));
  const score = scale(questions, marks);
  const claimed = await tx.examAttempt.updateMany({
    where: { id: attempt.id, state: 'active' },
    data: {
      marks,
      score,
      state: 'submitted',
      submittedAt: new Date(Math.min(+attempt.deadline, +now)),
    },
  });
  if (!claimed.count) return;
  await refreshGrade(tx, a, attempt.userId, now);
  if (score === null) {
    const teachers = await tx.user.findMany({ where: { role: 'teacher' }, select: { id: true } });
    await tx.notice.createMany({
      data: teachers.map((t) => ({
        userId: t.id,
        courseId: a.courseId,
        page: 'grade-exam',
        text: 'Bài kiểm tra cần chấm · ' + a.title,
      })),
    });
  }
}
let processing: Promise<void> | undefined;
export function settle() {
  if (!processing)
    processing = settleExpired().finally(() => {
      processing = undefined;
    });
  return processing;
}
async function settleExpired() {
  const now = new Date();
  const expired = await db.examAttempt.findMany({
    where: { state: 'active', deadline: { lte: now } },
    select: { assignmentId: true, userId: true, id: true },
  });
  for (const row of expired) {
    await db.$transaction(async (tx) => {
      await lockSeat(tx, row.assignmentId, row.userId);
      const attempt = await tx.examAttempt.findUnique({
        where: { id: row.id },
        include: { assignment: { include: { version: true } } },
      });
      if (!attempt || attempt.state !== 'active') return;
      const enrolled = await tx.member.findFirst({
        where: { userId: attempt.userId, courseId: attempt.courseId, status: 'active' },
      });
      if (!enrolled) {
        await tx.examAttempt.update({ where: { id: row.id }, data: { state: 'withdrawn' } });
        return;
      }
      await finish(
        tx,
        attempt.assignment,
        attempt,
        attempt.assignment.version.questions as Question[],
        now,
      );
    });
  }
  // Early submissions with unused attempts become final when the window closes.
  const closed = await db.examAssignment.findMany({
    where: { finalizedAt: null, closesAt: { lte: now } },
  });
  for (const a of closed) {
    const pending = await db.grade.findMany({
      where: { source, sourceId: a.id, status: { in: ['waiting', 'pending'] } },
    });
    for (const grade of pending)
      await db.$transaction(async (tx) => {
        if (['pending', 'waiting'].includes((await lockSeat(tx, a.id, grade.userId)).status))
          await refreshGrade(tx, a, grade.userId, now);
      });
    await db.examAssignment.update({ where: { id: a.id }, data: { finalizedAt: now } });
  }
}
export async function solutionsAvailable(a: ExamAssignment, published: boolean) {
  if (!published || !a.revealAt) return false;
  const last = await db.examAssignment.aggregate({
    _max: { closesAt: true },
    where: { versionId: a.versionId },
  });
  return canReveal(published, a.revealAt, last._max.closesAt || a.closesAt, new Date());
}
export async function canReadExamFile(user: User, id: string) {
  const seats = await db.grade.findMany({
    where: { source, userId: user.id, status: { not: 'exempt' } },
  });
  if (!seats.length) return false;
  const active = await db.member.findMany({
    where: { userId: user.id, status: 'active', course: { archived: false } },
  });
  const assignments = await db.examAssignment.findMany({
    where: {
      id: { in: seats.map((g) => g.sourceId) },
      courseId: { in: active.map((m) => m.courseId) },
      version: { fileIds: { has: id } },
    },
    include: { attempts: { where: { userId: user.id, state: 'active', deadline: { gt: new Date() } } } },
  });
  for (const a of assignments) {
    if (
      a.attempts.length ||
      (await solutionsAvailable(a, seats.find((g) => g.sourceId === a.id)?.status === 'published'))
    )
      return true;
  }
  return false;
}

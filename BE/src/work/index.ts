import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import type { Prisma, WorkSubmission } from '@prisma/client';
import { z } from 'zod';
import { db, type User, teacher, member, notify, fileAccess, recordGrade } from '../core';
import * as input from './input';
import {
  checkAnswer,
  checkRevision,
  gradeEntry,
  materialAccess,
  reviewQueue,
  studentView,
  submissionWindow,
  taskAccess,
} from './rules';

type Request = { user: User };
const publicFile = { id: true, name: true, mime: true, size: true } as const;
const publicUser = { id: true, name: true, username: true } as const;

function parse<T>(schema: z.ZodType<T>, body: unknown, message: string) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new BadRequestException(message);
  return parsed.data;
}

function validate<T>(check: () => T) {
  try {
    return check();
  } catch (err) {
    throw new BadRequestException(err instanceof Error ? err.message : 'Dữ liệu không hợp lệ.');
  }
}

// Prisma has no implicit ordering for an IN query. Keep the page order chosen by the student.
async function attachments(records: { fileIds: string[] }[]) {
  const ids = [...new Set(records.flatMap((item) => item.fileIds))];
  const all = await db.upload.findMany({ where: { id: { in: ids } }, select: publicFile });
  const byId = new Map(all.map((item) => [item.id, item]));
  return (row: { fileIds: string[] }) => row.fileIds.map((id) => byId.get(id)).filter(Boolean);
}

export async function canReadWorkFile(user: User, id: string): Promise<boolean> {
  if (user.role === 'teacher') return true;
  const memberships = await db.member.findMany({
    where: { userId: user.id, status: 'active', course: { archived: false } },
    select: { courseId: true },
  });
  const student = { id: user.id, courseIds: memberships.map((item) => item.courseId) };
  if (!student.courseIds.length) return false;
  const shared = await db.workMaterial.findMany({
    where: { fileIds: { has: id }, courseIds: { hasSome: student.courseIds } },
    select: { courseIds: true, hidden: true },
  });
  if (shared.some((item) => materialAccess(student, item))) return true;
  const own = await db.workSubmission.findMany({
    where: { fileIds: { has: id }, userId: user.id },
    select: { assignmentId: true, userId: true },
  });
  const tasks = await db.workAssignment.findMany({
    where: {
      courseId: { in: student.courseIds },
      userIds: { has: user.id },
      OR: [{ fileIds: { has: id } }, { id: { in: own.map((item) => item.assignmentId) } }],
    },
    select: { id: true, courseId: true, userIds: true, fileIds: true },
  });
  return tasks.some((task) =>
    task.fileIds.includes(id)
      ? taskAccess(student, task)
      : own.some((item) => item.assignmentId === task.id && taskAccess(student, task, item.userId)),
  );
}

async function informClass(material: { title: string; courseIds: string[] }) {
  const members = await db.member.findMany({
    where: { courseId: { in: material.courseIds }, status: 'active' },
    select: { userId: true, courseId: true },
  });
  const seen = new Set<string>();
  for (const courseId of material.courseIds) {
    const userIds = members
      .filter((m) => m.courseId === courseId && !seen.has(m.userId))
      .map((m) => m.userId);
    if (userIds.length) await notify(userIds, 'Tài liệu mới · ' + material.title, 'materials', courseId);
    userIds.forEach((id) => seen.add(id));
  }
}

async function materialById(id: string) {
  const item = await db.workMaterial.findUnique({ where: { id } });
  if (!item) throw new NotFoundException('Không tìm thấy tài liệu.');
  return item;
}

async function saveMaterial(user: User, body: unknown, id?: string) {
  teacher(user);
  const data = parse(
    input.material,
    body,
    'Hãy chọn lớp, điền tên, thêm tệp hoặc liên kết http/https hợp lệ.',
  );
  const courses = await db.course.count({ where: { id: { in: data.courseIds }, archived: false } });
  if (courses !== data.courseIds.length)
    throw new BadRequestException('Chỉ có thể chia sẻ với lớp đang hoạt động.');
  await fileAccess(user, data.fileIds);
  const previous = id ? await materialById(id) : null;
  const item = id
    ? await db.workMaterial.update({ where: { id }, data })
    : await db.workMaterial.create({ data });
  if (!item.hidden) {
    const added = item.courseIds.filter(
      (cid) => !previous || previous.hidden || !previous.courseIds.includes(cid),
    );
    if (added.length) await informClass({ ...item, courseIds: added });
  }
  return item;
}

async function latestForReview(tx: Prisma.TransactionClient, id: string) {
  const sub = await tx.workSubmission.findUnique({ where: { id } });
  if (!sub) throw new NotFoundException('Không tìm thấy bài nộp.');
  const task = await tx.workAssignment.findUnique({ where: { id: sub.assignmentId } });
  if (!task) throw new NotFoundException('Không tìm thấy bài tập.');
  // Every superseded attempt is closed by a redo request. Never overwrite the active grade with an old attempt.
  if (sub.redoDueAt) throw new ConflictException('Đã yêu cầu làm lại bài này.');
  const previous =
    sub.attempt > 1
      ? await tx.workSubmission.findUnique({
          where: {
            assignmentId_userId_attempt: {
              assignmentId: task.id,
              userId: sub.userId,
              attempt: sub.attempt - 1,
            },
          },
        })
      : null;
  return { task, sub, dueAt: previous?.redoDueAt ?? task.dueAt };
}

async function updateReview(
  tx: Prisma.TransactionClient,
  current: WorkSubmission,
  data: Prisma.WorkSubmissionUpdateManyMutationInput,
) {
  const result = await tx.workSubmission.updateMany({
    where: { id: current.id, updatedAt: current.updatedAt, redoDueAt: null },
    data,
  });
  if (!result.count) throw new ConflictException('Bài đã thay đổi. Hãy tải lại danh sách.');
}

@Controller('work')
export class WorkController {
  @Get('materials/:courseId')
  async materials(@Req() { user }: Request, @Param('courseId') courseId: string) {
    await member(user, courseId);
    const items = await db.workMaterial.findMany({
      where: { courseIds: { has: courseId }, ...(user.role === 'teacher' ? {} : { hidden: false }) },
      orderBy: { createdAt: 'desc' },
    });
    const files = await attachments(items);
    return items.map((item) => ({
      ...item,
      courseIds: user.role === 'teacher' ? item.courseIds : [courseId],
      files: files(item),
    }));
  }

  @Post('materials')
  createMaterial(@Req() { user }: Request, @Body() body: unknown) {
    return saveMaterial(user, body);
  }

  @Put('materials/:id')
  editMaterial(@Req() { user }: Request, @Param('id') id: string, @Body() body: unknown) {
    return saveMaterial(user, body, id);
  }

  @Patch('materials/:id')
  async visibility(@Req() { user }: Request, @Param('id') id: string, @Body() body: unknown) {
    teacher(user);
    const data = parse(z.object({ hidden: z.boolean() }), body, 'Trạng thái không hợp lệ.');
    const old = await materialById(id);
    const item = await db.workMaterial.update({ where: { id }, data });
    if (old.hidden && !item.hidden) await informClass(item);
    return item;
  }

  @Delete('materials/:id')
  async removeMaterial(@Req() { user }: Request, @Param('id') id: string) {
    teacher(user);
    await materialById(id);
    await db.workMaterial.delete({ where: { id } });
    return { ok: true };
  }

  @Get('reviews')
  async reviews(@Req() { user }: Request) {
    teacher(user);
    const courses = await db.course.findMany({ where: { archived: false }, select: { id: true } });
    const entries = await db.grade.findMany({
      where: {
        source: 'work',
        status: { in: ['pending', 'graded'] },
        courseId: { in: courses.map((c) => c.id) },
      },
      select: { sourceId: true, courseId: true, title: true, status: true },
      orderBy: { updatedAt: 'asc' },
    });
    return reviewQueue(entries);
  }

  @Get('assignments/:courseId')
  async assignments(@Req() { user }: Request, @Param('courseId') courseId: string) {
    await member(user, courseId);
    const staff = user.role === 'teacher';
    const tasks = await db.workAssignment.findMany({
      where: { courseId, ...(staff ? {} : { userIds: { has: user.id } }) },
      orderBy: { createdAt: 'desc' },
    });
    const submissions = await db.workSubmission.findMany({
      where: {
        assignmentId: { in: tasks.map((task) => task.id) },
        ...(staff ? {} : { userId: user.id }),
      },
      orderBy: { attempt: 'desc' },
    });
    const files = await attachments([...tasks, ...submissions]);
    const students = staff
      ? await db.member.findMany({
          where: {
            courseId,
            OR: [{ status: 'active' }, { userId: { in: tasks.flatMap((task) => task.userIds) } }],
          },
          select: { user: { select: publicUser }, status: true },
          orderBy: { user: { name: 'asc' } },
        })
      : [];
    const changes = staff
      ? await db.workScoreChange.findMany({
          where: { submissionId: { in: submissions.map((row) => row.id) } },
          orderBy: { createdAt: 'desc' },
        })
      : [];
    return {
      students: students.map((m) => ({ ...m.user, active: m.status === 'active' })),
      assignments: tasks.map((task) => ({
        ...task,
        userIds: staff ? task.userIds : [user.id],
        files: files(task),
        submissions: submissions
          .filter((row) => row.assignmentId === task.id)
          .map((row) => ({
            ...(staff ? row : studentView(row)),
            files: files(row),
            ...(staff ? { changes: changes.filter((change) => change.submissionId === row.id) } : {}),
          })),
      })),
    };
  }

  @Post('assignments')
  async assign(@Req() { user }: Request, @Body() body: unknown) {
    teacher(user);
    const data = parse(
      input.assignment,
      body,
      'Kiểm tra tên bài tập, hình thức trả lời, học sinh và hạn nộp.',
    );
    await member(user, data.courseId);
    await fileAccess(user, data.fileIds);
    const task = await db.$transaction(
      async (tx) => {
        const roster = await tx.member.findMany({
          where: {
            courseId: data.courseId,
            status: 'active',
            course: { archived: false },
            ...(data.userIds ? { userId: { in: data.userIds } } : {}),
          },
          select: { userId: true },
        });
        if (!roster.length || (data.userIds && data.userIds.length !== roster.length))
          throw new BadRequestException('Hãy chọn học sinh đang học trong lớp.');
        const userIds = roster.map((m) => m.userId);
        const created = await tx.workAssignment.create({ data: { ...data, userIds } });
        for (const userId of userIds) await recordGrade(gradeEntry(created, userId, 'assigned'), tx);
        return created;
      },
      { timeout: 20000 },
    );
    await notify(task.userIds, 'Bài tập mới · ' + task.title, 'homework', task.courseId);
    return task;
  }

  @Post('assignments/:id/submit')
  async submit(@Req() { user }: Request, @Param('id') id: string, @Body() body: unknown) {
    if (user.role !== 'student') throw new ForbiddenException('Chỉ học sinh được nộp bài.');
    const data = parse(input.response, body, 'Kiểm tra nội dung bài làm và tệp đính kèm.');
    const task = await db.workAssignment.findUnique({ where: { id } });
    if (!task || !task.userIds.includes(user.id))
      throw new ForbiddenException('Bài này chưa được giao cho bạn.');
    await member(user, task.courseId);
    await fileAccess(user, data.fileIds);
    const files = await db.upload.findMany({
      where: { id: { in: data.fileIds } },
      select: { mime: true },
    });
    validate(() =>
      checkAnswer(
        task.kind,
        data.answer,
        files.map((file) => file.mime),
      ),
    );
    const sub = await db
      .$transaction(async (tx) => {
        const latest = await tx.workSubmission.findFirst({
          where: { assignmentId: id, userId: user.id },
          orderBy: { attempt: 'desc' },
        });
        const submittedAt = new Date();
        const timing = validate(() => submissionWindow(task, latest, submittedAt));
        const result = await tx.workSubmission.create({
          data: { assignmentId: id, userId: user.id, ...data, ...timing, submittedAt },
        });
        await recordGrade(gradeEntry(task, user.id, 'pending', latest?.redoDueAt ?? task.dueAt), tx);
        return result;
      })
      .catch((err: unknown) => {
        if (err && typeof err === 'object' && 'code' in err && err.code === 'P2002')
          throw new ConflictException('Bài đã được nộp. Hãy tải lại danh sách.');
        throw err;
      });
    const teachers = await db.user.findMany({ where: { role: 'teacher' }, select: { id: true } });
    await notify(
      teachers.map((t) => t.id),
      user.name + ' đã nộp bài · ' + task.title,
      'grade-work',
      task.courseId,
    );
    return sub;
  }

  @Post('submissions/:id/grade')
  async grade(@Req() { user }: Request, @Param('id') id: string, @Body() body: unknown) {
    teacher(user);
    const { score, comment, publish, reason } = parse(
      input.evaluation,
      body,
      'Nhập điểm từ 0 đến 10 và kiểm tra nhận xét.',
    );
    const { task, sub } = await db.$transaction(async (tx) => {
      const { task, sub, dueAt } = await latestForReview(tx, id);
      validate(() => checkRevision(sub.score, score, reason));
      if (sub.published && !publish)
        throw new BadRequestException('Bài đã trả. Hãy công bố điểm đã sửa.');
      await updateReview(tx, sub, { score, comment, published: publish });
      if (sub.score !== null && sub.score !== score)
        await tx.workScoreChange.create({
          data: { submissionId: id, oldScore: sub.score, newScore: score, reason },
        });
      await recordGrade(
        gradeEntry(task, sub.userId, publish ? 'published' : 'graded', dueAt, score, comment),
        tx,
      );
      return { task, sub };
    });
    if (publish) await notify([sub.userId], 'Đã trả bài · ' + task.title, 'homework', task.courseId);
    return { ok: true };
  }

  @Post('submissions/:id/redo')
  async requestRedo(@Req() { user }: Request, @Param('id') id: string, @Body() body: unknown) {
    teacher(user);
    const { dueAt, comment } = parse(input.redo, body, 'Kiểm tra hạn nộp mới và hướng dẫn.');
    if (dueAt <= new Date()) throw new BadRequestException('Chọn hạn nộp mới trong tương lai.');
    const { task, sub } = await db.$transaction(async (tx) => {
      const { task, sub } = await latestForReview(tx, id);
      const active = await tx.member.findFirst({
        where: {
          courseId: task.courseId,
          userId: sub.userId,
          status: 'active',
          course: { archived: false },
        },
      });
      if (!active) throw new BadRequestException('Học sinh không còn học trong lớp này.');
      await updateReview(tx, sub, { redoDueAt: dueAt, redoNote: comment });
      await recordGrade(gradeEntry(task, sub.userId, 'assigned', dueAt), tx);
      return { task, sub };
    });
    await notify([sub.userId], 'Cần làm lại · ' + task.title, 'homework', task.courseId);
    return { ok: true };
  }
}

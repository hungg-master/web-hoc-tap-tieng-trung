import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Req,
  Body,
  ConflictException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { db, User, teacher, member, notify, recordGrade } from '../core';
import {
  Question,
  questionSchema,
  parseQuestions,
  candidateQuestion,
  deadline,
  nextAttempt,
  scale,
  markedQuestions,
  gradeStats,
} from './rules';
import {
  bad,
  read,
  required,
  attachments,
  source,
  lockSeat,
  candidate,
  gradeData,
  refreshGrade,
  finish,
  settle,
  solutionsAvailable,
} from './service';
export { canReadExamFile } from './service';

type Request = { user: User };
const key = z.string().min(1).max(80);
const date = z.iso.datetime({ offset: true }).transform((s) => new Date(s));
const schedule = z.object({
  courseIds: z.array(key).min(1).max(100),
  opensAt: date,
  closesAt: date,
  revealAt: date.nullish(),
  duration: z.number().int().min(1).max(1440).default(30),
  limit: z.number().int().min(1).max(50).default(1),
  policy: z.enum(['best', 'last', 'average']).default('best'),
  category: z.enum(['Kiểm tra', 'Giữa kỳ', 'Cuối kỳ']).default('Kiểm tra'),
  confirmed: z.boolean().default(false),
});
const saveSchema = z.object({
  revision: z.number().int().nonnegative(),
  answers: z.array(z.union([z.string().max(20000), z.array(z.string().max(1000)).max(50)])).max(200),
});
const privateFields = { id: true, name: true, username: true };
function validated(input: unknown) {
  try {
    return parseQuestions(input);
  } catch (e) {
    return bad(
      e instanceof Error && !(e instanceof z.ZodError)
        ? e.message
        : 'Cần ít nhất một câu hỏi hợp lệ. Vui lòng kiểm tra nội dung và điểm từng câu.',
    );
  }
}

@Controller('exams')
export class ExamsController {
  private timer?: ReturnType<typeof setInterval>;
  onModuleInit() {
    const tick = () => settle().catch((e) => Logger.error(e, 'Exams'));
    void tick();
    this.timer = setInterval(tick, 8000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }

  @Get()
  async list(@Req() { user }: Request) {
    await settle();
    const isTeacher = user.role === 'teacher';
    const courses = await db.course.findMany({
      where: {
        archived: false,
        ...(isTeacher ? {} : { members: { some: { status: 'active', userId: user.id } } }),
      },
      select: { id: true },
    });
    const courseId = { in: courses.map((c) => c.id) };
    const grades = await db.grade.findMany({
      where: { source, courseId, ...(isTeacher ? {} : { userId: user.id }) },
    });
    const assignments = await db.examAssignment.findMany({
      where: { courseId, ...(isTeacher ? {} : { id: { in: grades.map((g) => g.sourceId) } }) },
      orderBy: { createdAt: 'desc' },
      include: {
        attempts: {
          where: { state: { not: 'withdrawn' }, ...(isTeacher ? {} : { userId: user.id }) },
          select: { id: true, number: true, state: true, deadline: true, userId: true, score: true },
          orderBy: { number: 'asc' },
        },
      },
    });
    const rows = assignments.map(({ attempts, versionId, draftId, ...a }) => {
      const seats = grades.filter((g) => g.sourceId === a.id);
      if (isTeacher) {
        const submitted = attempts.filter((t) => t.state === 'submitted');
        const pending = submitted.filter(
          (t) =>
            t.score === null &&
            (a.policy !== 'last' ||
              !submitted.some((other) => other.userId === t.userId && other.number > t.number)),
        );
        return {
          ...a,
          assigned: seats.filter((g) => g.status !== 'exempt').length,
          submitted: new Set(submitted.map((t) => t.userId)).size,
          pending: pending.length,
          ready: seats.filter((g) => g.status === 'graded').length,
        };
      }
      const grade = seats[0];
      const published = grade.status === 'published';
      return {
        ...a,
        status: grade.status,
        score: published ? grade.score : null,
        comment: published ? grade.comment : '',
        used: attempts.length,
        active: attempts.find((t) => t.state === 'active')?.id || null,
      };
    });
    return {
      now: new Date(),
      assignments: rows,
      drafts: isTeacher ? await db.examDraft.findMany({ orderBy: { updatedAt: 'desc' } }) : [],
      bank: isTeacher ? await db.bankQuestion.findMany({ orderBy: { updatedAt: 'desc' } }) : [],
    };
  }

  @Post('bank')
  async saveQuestion(@Req() { user }: Request, @Body() body: unknown) {
    teacher(user);
    const { id, content } = read(z.object({ id: key.optional(), content: questionSchema }), body);
    const [q] = validated([content]);
    await attachments(user, [q]);
    const data = { content: q };
    return id ? db.bankQuestion.update({ where: { id }, data }) : db.bankQuestion.create({ data });
  }
  @Delete('bank/:id')
  async deleteQuestion(@Req() { user }: Request, @Param('id') id: string) {
    teacher(user);
    await db.bankQuestion.delete({ where: { id } });
    return { ok: true };
  }
  @Post('drafts')
  async saveDraft(@Req() { user }: Request, @Body() body: unknown) {
    teacher(user);
    const { id, title, questions } = read(
      z.object({
        id: key.optional(),
        title: z.string().trim().min(1).max(200),
        questions: z.array(questionSchema).max(200),
      }),
      body,
    );
    await attachments(user, questions);
    const data = { title, questions };
    return id ? db.examDraft.update({ where: { id }, data }) : db.examDraft.create({ data });
  }

  @Post('drafts/:id/assign')
  async assign(@Req() { user }: Request, @Param('id') id: string, @Body() body: unknown) {
    teacher(user);
    const { courseIds, confirmed, ...timing } = read(schedule, body);
    if (timing.opensAt >= timing.closesAt || timing.closesAt <= new Date())
      bad('Giờ đóng phải sau giờ mở và sau hiện tại.');
    if (timing.revealAt && timing.revealAt < timing.closesAt)
      bad('Chỉ được mở lời giải sau khi đóng đề.');
    const draft = required(await db.examDraft.findUnique({ where: { id } }));
    const questions = validated(draft.questions);
    const fileIds = await attachments(user, questions);
    const versionId = createHash('sha256').update(JSON.stringify(questions)).digest('hex');
    const courses = await db.course.findMany({
      where: { id: { in: courseIds }, archived: false },
      include: {
        members: {
          where: { status: 'active' },
          select: { userId: true, user: { select: privateFields } },
        },
      },
    });
    if (courses.length !== courseIds.length) bad('Vui lòng chọn các lớp đang hoạt động.');
    const previous = await db.examAssignment.findMany({ where: { versionId }, select: { id: true } });
    const recipients = await db.grade.findMany({
      where: { source, sourceId: { in: previous.map((a) => a.id) }, status: { not: 'exempt' } },
    });
    const seen = new Set(recipients.map((g) => g.userId));
    const duplicates = new Set<string>();
    for (const course of courses)
      for (const m of course.members) {
        if (seen.has(m.userId)) duplicates.add(m.user.name + ' (' + m.user.username + ')');
        seen.add(m.userId);
      }
    if (duplicates.size && !confirmed)
      throw new ConflictException(
        'Trùng học sinh · ' +
          [...duplicates].slice(0, 10).join(', ') +
          '. Vẫn giao riêng cho từng lớp? Có thể miễn trong danh sách chấm.',
      );
    const result = await db.$transaction(
      async (tx) => {
        await tx.examVersion.upsert({
          where: { id: versionId },
          create: { id: versionId, questions, fileIds },
          update: {},
        });
        const assignments = [];
        for (const c of courses) {
          const a = await tx.examAssignment.create({
            data: { draftId: id, versionId, courseId: c.id, title: draft.title, ...timing },
          });
          for (const m of c.members)
            await recordGrade({ ...gradeData(a, m.userId), status: 'assigned' }, tx);
          assignments.push(a);
        }
        return assignments;
      },
      { timeout: 30000 },
    );
    for (const c of courses)
      await notify(
        c.members.map((m) => m.userId),
        'Đề mới · ' + draft.title,
        'exams',
        c.id,
      );
    return result;
  }

  @Post('assignments/:id/roster')
  async roster(@Req() { user }: Request, @Param('id') id: string, @Body() body: unknown) {
    teacher(user);
    const { userId, exempt } = read(z.object({ userId: key, exempt: z.boolean() }), body);
    const a = required(await db.examAssignment.findUnique({ where: { id } }));
    if (a.closesAt <= new Date()) bad('Đề đã đóng.');
    required(await db.member.findFirst({ where: { userId, courseId: a.courseId, status: 'active' } }));
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Grade" WHERE "source"='exam' AND "sourceId"=${id} AND "userId"=${userId} FOR UPDATE`;
      if (await tx.examAttempt.count({ where: { assignmentId: id, userId } }))
        bad('Học sinh đã bắt đầu làm bài.');
      await recordGrade({ ...gradeData(a, userId), status: exempt ? 'exempt' : 'assigned' }, tx);
    });
    await notify([userId], (exempt ? 'Được miễn · ' : 'Bài kiểm tra · ') + a.title, 'exams', a.courseId);
    return { ok: true };
  }

  @Post('assignments/:id/start')
  async start(@Req() { user }: Request, @Param('id') id: string, @Body() body: unknown) {
    const { number } = read(z.object({ number: z.number().int().positive().optional() }), body || {});
    const a = required(
      await db.examAssignment.findUnique({ where: { id }, include: { version: true } }),
    );
    await member(user, a.courseId);
    await settle();
    return db.$transaction(async (tx) => {
      await lockSeat(tx, id, user.id);
      await candidate(tx, user, a.courseId);
      const attempts = await tx.examAttempt.findMany({
        where: { assignmentId: id, userId: user.id },
        orderBy: { number: 'asc' },
      });
      const now = new Date();
      const next = nextAttempt(a, attempts, now);
      if (!next || attempts.some((t) => t.state === 'active' && t.deadline <= now))
        return bad('Đề chưa mở, đã đóng hoặc đã hết lượt làm bài.');
      if (typeof next === 'number' && number !== undefined && number !== next)
        bad('Lượt này đã kết thúc. Hãy tải lại danh sách.');
      const attempt =
        typeof next === 'string'
          ? required(attempts.find((t) => t.id === next))
          : await tx.examAttempt.create({
              data: {
                assignmentId: id,
                userId: user.id,
                courseId: a.courseId,
                startedAt: now,
                deadline: deadline(now, a.duration, a.closesAt),
                number: next,
              },
            });
      return {
        now,
        id: attempt.id,
        title: a.title,
        number: attempt.number,
        deadline: attempt.deadline,
        savedAt: attempt.savedAt,
        answers: attempt.answers,
        revision: attempt.revision,
        questions: (a.version.questions as Question[]).map(candidateQuestion),
      };
    });
  }

  @Put('attempts/:id')
  async save(@Req() { user }: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.write(user, id, read(saveSchema, body), false);
  }
  @Post('attempts/:id/submit')
  async submit(@Req() { user }: Request, @Param('id') id: string, @Body() body: unknown) {
    const payload = read(saveSchema.optional(), body && Object.keys(body).length ? body : undefined);
    return this.write(user, id, payload, true);
  }
  private async write(
    user: User,
    id: string,
    data: z.infer<typeof saveSchema> | undefined,
    submit: boolean,
  ) {
    const row = required(
      await db.examAttempt.findFirst({
        where: { id, userId: user.id },
        select: { assignmentId: true, courseId: true },
      }),
    );
    await member(user, row.courseId);
    return db.$transaction(async (tx) => {
      await lockSeat(tx, row.assignmentId, user.id);
      await candidate(tx, user, row.courseId);
      const a = required(
        await tx.examAttempt.findUnique({
          where: { id },
          include: { assignment: { include: { version: true } } },
        }),
      );
      if (a.state === 'withdrawn') throw new ForbiddenException();
      const now = new Date();
      if (a.state === 'submitted')
        return { id, state: a.state, now, savedAt: a.savedAt, revision: a.revision };
      const questions = a.assignment.version.questions as Question[];
      const elapsed = now >= a.deadline;
      if (data && !elapsed) {
        if (data.revision !== a.revision)
          throw new ConflictException('Bài đã thay đổi ở cửa sổ khác. Hãy tải lại để tiếp tục.');
        if (data.answers.length > questions.length) bad('Số câu trả lời không hợp lệ.');
        const saved = await tx.examAttempt.updateMany({
          where: { id, state: 'active', revision: data.revision },
          data: { revision: { increment: 1 }, savedAt: now, answers: data.answers },
        });
        if (!saved.count) throw new ConflictException('Lượt thi đã thay đổi. Hãy tải lại.');
        a.answers = data.answers;
        a.savedAt = now;
        a.revision++;
      }
      if (submit || elapsed) await finish(tx, a.assignment, a, questions, now);
      return {
        id,
        state: submit || elapsed ? 'submitted' : 'active',
        revision: a.revision,
        savedAt: a.savedAt,
        now,
      };
    });
  }
  @Get('assignments/:id')
  async detail(@Req() { user }: Request, @Param('id') id: string) {
    const a = required(await db.examAssignment.findUnique({ where: { id } }));
    await member(user, a.courseId);
    await settle();
    const isTeacher = user.role === 'teacher';
    const grades = await db.grade.findMany({
      where: { source, sourceId: id, ...(isTeacher ? {} : { userId: user.id }) },
    });
    const questionsAllowed =
      isTeacher || (await solutionsAvailable(a, grades[0]?.status === 'published'));
    if (!questionsAllowed) throw new ForbiddenException('Bài làm và lời giải chưa được mở.');
    const version = required(await db.examVersion.findUnique({ where: { id: a.versionId } }));
    const questions = version.questions as Question[];
    const attempts = await db.examAttempt.findMany({
      where: { assignmentId: id, ...(isTeacher ? {} : { userId: user.id, state: 'submitted' }) },
      orderBy: { number: 'asc' },
      include: { changes: isTeacher ? { orderBy: { createdAt: 'desc' } } : false },
    });
    if (!isTeacher)
      return {
        questions,
        attempts: attempts.map(({ number, score, comment, marks, answers, submittedAt }) => ({
          number,
          score,
          comment,
          marks,
          answers,
          submittedAt,
        })),
      };
    const enrolled = await db.member.findMany({ where: { courseId: a.courseId, status: 'active' } });
    const users = await db.user.findMany({
      where: { id: { in: [...enrolled.map((m) => m.userId), ...grades.map((g) => g.userId)] } },
      select: privateFields,
      orderBy: { name: 'asc' },
    });
    const roster = users.map((u) => {
      const g = grades.find((g) => g.userId === u.id);
      return {
        ...u,
        active: enrolled.some((m) => m.userId === u.id),
        status: g?.status || 'missing',
        score: g?.score ?? null,
        attempts: attempts.filter((t) => t.userId === u.id),
      };
    });
    const graded = new Set(
      grades.filter((g) => ['graded', 'published'].includes(g.status)).map((g) => g.userId),
    );
    return {
      questions,
      roster,
      stats: gradeStats(
        questions,
        attempts.filter((at) => at.state === 'submitted' && graded.has(at.userId)),
        a.policy,
      ),
    };
  }

  @Post('attempts/:id/grade')
  async grade(@Req() { user }: Request, @Param('id') id: string, @Body() body: unknown) {
    teacher(user);
    const data = read(
      z.object({
        marks: z.array(z.number()).max(200),
        reason: z.string().trim().max(2000).default(''),
        comment: z.string().trim().max(8000).default(''),
      }),
      body,
    );
    const row = required(await db.examAttempt.findUnique({ where: { id } }));
    return db.$transaction(async (tx) => {
      await lockSeat(tx, row.assignmentId, row.userId);
      const attempt = required(
        await tx.examAttempt.findFirst({
          where: { id, state: 'submitted' },
          include: { assignment: { include: { version: true } } },
        }),
      );
      const questions = attempt.assignment.version.questions as Question[];
      const before = attempt.marks as (number | null)[];
      try {
        markedQuestions(questions, before, data.marks, data.reason);
      } catch (e) {
        return bad((e as Error).message);
      }
      const score = scale(questions, data.marks);
      const after = { marks: data.marks, comment: data.comment, score };
      await tx.examMarkChange.create({
        data: {
          attemptId: id,
          teacherId: user.id,
          reason: data.reason || 'Chấm bài và nhận xét',
          before: { marks: before, score: attempt.score, comment: attempt.comment },
          after,
        },
      });
      await tx.examAttempt.update({ where: { id }, data: after });
      await refreshGrade(tx, attempt.assignment, attempt.userId, new Date());
      return { score };
    });
  }

  @Post('assignments/:id/publish')
  async publish(@Req() { user }: Request, @Param('id') id: string, @Body() body: unknown) {
    teacher(user);
    const { userId } = read(z.object({ userId: key.optional() }), body || {});
    const a = required(await db.examAssignment.findUnique({ where: { id } }));
    await settle();
    const released = await db.grade.updateManyAndReturn({
      where: { source, sourceId: id, status: 'graded', userId, score: { not: null } },
      data: { status: 'published' },
      select: { userId: true },
    });
    if (!released.length) bad('Chưa có điểm đủ điều kiện công bố.');
    const enrolled = await db.member.findMany({
      where: { courseId: a.courseId, status: 'active', userId: { in: released.map((g) => g.userId) } },
    });
    await notify(
      enrolled.map((m) => m.userId),
      'Đã có điểm · ' + a.title,
      'exams',
      a.courseId,
    );
    return { count: released.length };
  }
  @Put('assignments/:id/solutions')
  async solutions(@Req() { user }: Request, @Param('id') id: string, @Body() body: unknown) {
    teacher(user);
    const { revealAt } = read(z.object({ revealAt: date.nullable() }), body);
    const a = required(await db.examAssignment.findUnique({ where: { id } }));
    if (revealAt && revealAt < a.closesAt) bad('Chỉ được mở lời giải sau khi đóng đề.');
    return db.examAssignment.update({ where: { id }, data: { revealAt } });
  }
}

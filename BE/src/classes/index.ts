import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { randomInt, randomUUID } from 'node:crypto';
import { db, User, teacher, member } from '../core';
import {
  courseInput,
  coursePatch,
  joinInput,
  lessonInput,
  lessonPatch,
  memberInput,
  parseInput,
  periodInput,
  recordInput,
  scheduleInput,
} from './inputs';
import {
  dateRange,
  joinStatus,
  overlaps,
  planCourse,
  planWeekly,
  revise,
  summarize,
  validRoster,
} from './rules';

type Request = { user: User };
type Tx = Prisma.TransactionClient;
const identity = { id: true, name: true, username: true } as const;

function newCode() {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  return Array.from({ length: 9 }, () => alphabet[randomInt(alphabet.length)]).join('');
}

function checkDates(course: { startAt?: Date | null; endAt?: Date | null }) {
  if (course.startAt && course.endAt && course.startAt > course.endAt)
    throw new BadRequestException('Ngày kết thúc khóa học phải từ ngày bắt đầu trở đi.');
}

function period(query: unknown) {
  const { from, to, courseId } = parseInput(periodInput, query);
  return {
    courseId,
    startAt: from || to ? dateRange(from ?? '0001-01-02', to ?? '9999-12-30') : undefined,
  };
}

// Serialize joins, removals, code changes and archival for the same classroom.
async function lockCourse(tx: Tx, id: string, archivedAllowed = false) {
  await tx.$queryRaw`SELECT id FROM "Course" WHERE id = ${id} FOR UPDATE`;
  const course = await tx.course.findUnique({ where: { id } });
  if (!course) throw new NotFoundException('Không tìm thấy lớp học.');
  if (course.archived && !archivedAllowed)
    throw new BadRequestException('Hãy khôi phục lớp trước khi cập nhật.');
  return course;
}

async function announce(tx: Tx, courseId: string, text: string) {
  const students = await tx.member.findMany({
    where: { courseId, status: 'active' },
    select: { userId: true },
  });
  if (students.length)
    await tx.notice.createMany({
      data: students.map(({ userId }) => ({ userId, text, page: 'schedule', courseId })),
    });
}

// All schedule writes for this teacher must check availability under the same lock.
async function lockSchedule(tx: Tx, user: User) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
}

type ScheduledTime = { startAt: Date; endAt: Date; cancelled?: boolean };
async function scheduleConflicts(tx: Tx, rows: ScheduledTime[], exclude: string[] = []) {
  const live = rows.filter((row) => !row.cancelled).sort((a, b) => +a.startAt - +b.startAt);
  if (!live.length) return [];
  if (live.some((row, i) => i > 0 && overlaps(live[i - 1], row)))
    throw new ConflictException('Trùng giờ giữa các buổi trong lịch lặp.');
  const possible = await tx.lesson.findMany({
    where: {
      course: { archived: false },
      cancelled: false,
      id: { notIn: exclude },
      endAt: { gt: live[0].startAt },
      startAt: { lt: live[live.length - 1].endAt },
    },
    select: { startAt: true, endAt: true, course: { select: { name: true } } },
    orderBy: { startAt: 'asc' },
  });
  // Both lists are chronological. A past slot cannot clash with any later lesson.
  let i = 0;
  return possible.filter((item) => {
    while (i < live.length && live[i].endAt <= item.startAt) i++;
    return i < live.length && overlaps(item, live[i]);
  });
}

async function checkSchedule(tx: Tx, rows: ScheduledTime[], exclude: string[] = []) {
  const [clash] = await scheduleConflicts(tx, rows, exclude);
  if (clash)
    throw new ConflictException(
      'Trùng giờ với lớp ' + clash.course.name + ' lúc ' + vnTime(clash.startAt) + '.',
    );
}

function vnTime(time: Date) {
  return time.toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

@Controller('classes')
export class ClassesController {
  @Get()
  async list(@Req() { user }: Request) {
    const orderBy = { createdAt: 'desc' } as const;
    const lessons = {
      where: { cancelled: false, endAt: { gt: new Date() } },
      orderBy: { startAt: 'asc' },
      take: 1,
      select: { startAt: true, endAt: true },
    } as const;
    const lessonCount = { where: { cancelled: false } };
    if (user.role === 'teacher')
      return db.course.findMany({
        orderBy,
        include: {
          lessons,
          _count: { select: { members: { where: { status: 'active' } }, lessons: lessonCount } },
        },
      });
    return db.course.findMany({
      orderBy,
      where: { archived: false, members: { some: { userId: user.id, status: 'active' } } },
      select: {
        id: true,
        name: true,
        description: true,
        level: true,
        place: true,
        mode: true,
        startAt: true,
        endAt: true,
        archived: true,
        lessons,
        _count: { select: { lessons: lessonCount } },
      },
    });
  }

  @Post('schedule-preview')
  async preview(@Req() { user }: Request, @Body() body: unknown) {
    teacher(user);
    const { schedule, ...dates } = parseInput(scheduleInput, body);
    checkDates(dates);
    const rows = planCourse(dates, schedule);
    return {
      count: rows.length,
      firstAt: rows[0].startAt,
      lastAt: rows[rows.length - 1].startAt,
      conflicts: await scheduleConflicts(db, rows),
    };
  }

  @Post()
  async create(@Req() { user }: Request, @Body() body: unknown) {
    teacher(user);
    const { schedule, ...data } = parseInput(courseInput, body);
    checkDates(data);
    const course = { ...data, code: newCode() };
    if (!schedule) return db.course.create({ data: course });
    const rows = planCourse(data, schedule);
    return db.$transaction(async (tx) => {
      await lockSchedule(tx, user);
      await checkSchedule(tx, rows);
      const created = await tx.course.create({ data: course });
      await tx.lesson.createMany({
        data: rows.map((row, index) => ({
          ...row,
          courseId: created.id,
          title: 'Buổi ' + (index + 1),
          place: created.place,
        })),
      });
      return created;
    });
  }

  @Patch(':id')
  async edit(@Req() { user }: Request, @Param('id') id: string, @Body() body: unknown) {
    teacher(user);
    const data = parseInput(coursePatch, body);
    return db.$transaction(async (tx) => {
      const course = await lockCourse(tx, id, true);
      checkDates({ ...course, ...data });
      return tx.course.update({ where: { id }, data });
    });
  }

  @Post(':id/code')
  async rotate(@Req() { user }: Request, @Param('id') id: string) {
    teacher(user);
    return db.$transaction(async (tx) => {
      await lockCourse(tx, id);
      return tx.course.update({ where: { id }, data: { code: newCode() } });
    });
  }

  @Get('requests')
  async requests(@Req() { user }: Request) {
    return db.member.findMany({
      where: {
        course: { archived: false },
        ...(user.role === 'teacher'
          ? { status: 'pending' }
          : { userId: user.id, status: { in: ['pending', 'denied'] } }),
      },
      select: {
        id: true,
        status: true,
        courseId: true,
        course: { select: { name: true } },
        user: { select: identity },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  @Post('join')
  async join(@Req() { user }: Request, @Body() body: unknown) {
    if (user.role !== 'student') throw new ForbiddenException('Chỉ học sinh có thể tham gia lớp.');
    const { code } = parseInput(joinInput, body);
    const invalid = new BadRequestException('Mã lớp không đúng hoặc liên kết đã hết hiệu lực.');
    return db.$transaction(async (tx) => {
      const match = await tx.course.findUnique({ where: { code }, select: { id: true } });
      if (!match) throw invalid;
      const courseId = match.id;
      const course = await lockCourse(tx, courseId, true);
      if (course.code !== code || course.archived) throw invalid;
      const key = { userId: user.id, courseId };
      const where = { courseId_userId: key };
      const before = await tx.member.findUnique({ where });
      const status = joinStatus(course.approval, before?.status);
      if (before?.status !== status) {
        await tx.member.upsert({ where, create: { ...key, status }, update: { status } });
        const owners = await tx.user.findMany({ where: { role: 'teacher' }, select: { id: true } });
        const text =
          user.name +
          (status === 'pending' ? ' yêu cầu vào lớp ' : ' đã tham gia lớp ') +
          course.name +
          '.';
        if (owners.length)
          await tx.notice.createMany({
            data: owners.map(({ id }) => ({ userId: id, text, page: 'classes', courseId })),
          });
      }
      return { courseId, status };
    });
  }

  @Get(':id/members')
  async roster(@Req() { user }: Request, @Param('id') courseId: string) {
    teacher(user);
    return db.member.findMany({
      where: { courseId, status: { in: ['pending', 'active'] } },
      select: { id: true, status: true, user: { select: identity } },
      orderBy: { user: { name: 'asc' } },
    });
  }

  @Post(':id/members')
  async setMember(@Req() { user }: Request, @Param('id') courseId: string, @Body() body: unknown) {
    teacher(user);
    const { userId, status } = parseInput(memberInput, body);
    return db.$transaction(async (tx) => {
      const course = await lockCourse(tx, courseId);
      const student = await tx.user.findFirst({
        where: { id: userId, role: 'student' },
        select: { id: true },
      });
      if (!student) throw new BadRequestException('Không tìm thấy học sinh.');
      const key = { courseId, userId };
      const where = { courseId_userId: key };
      const previous = await tx.member.findUnique({ where });
      if (previous?.status === status) return previous;
      if (
        (status === 'denied' && previous?.status !== 'pending') ||
        (status === 'removed' && previous?.status !== 'active')
      )
        throw new ConflictException('Danh sách lớp đã thay đổi. Vui lòng tải lại trang.');
      const result = await tx.member.upsert({ where, create: { ...key, status }, update: { status } });
      if (status === 'removed')
        await tx.examAttempt.updateMany({
          where: { courseId, userId, state: 'active' },
          data: { state: 'withdrawn' },
        });
      const prefix = {
        active: 'Bạn đã được thêm vào lớp ',
        removed: 'Bạn đã rời lớp ',
        denied: 'Yêu cầu tham gia đã bị từ chối ở lớp ',
      };
      await tx.notice.create({
        data: {
          userId,
          text: prefix[status] + course.name + '.',
          page: 'classes',
          courseId: status === 'active' ? courseId : null,
        },
      });
      return result;
    });
  }

  @Get('lessons')
  async lessons(@Req() { user }: Request, @Query() query: unknown) {
    const { courseId, startAt } = period(query);
    if (courseId) await member(user, courseId);
    return db.lesson.findMany({
      where: {
        courseId,
        startAt,
        course: {
          archived: false,
          ...(user.role === 'teacher'
            ? {}
            : { members: { some: { userId: user.id, status: 'active' } } }),
        },
      },
      orderBy: { startAt: 'asc' },
    });
  }

  @Post(':id/lessons')
  async createLessons(@Req() { user }: Request, @Param('id') courseId: string, @Body() body: unknown) {
    teacher(user);
    const data = parseInput(lessonInput, body);
    const times = planWeekly(data, data.repeatUntil, data.weekdays);
    const seriesId = times.length > 1 ? randomUUID() : null;
    return db.$transaction(async (tx) => {
      await lockSchedule(tx, user);
      const course = await lockCourse(tx, courseId);
      if (!data.allowOverlap) await checkSchedule(tx, times);
      const rows = times.map((time) => ({
        ...time,
        seriesId,
        title: data.title,
        place: data.place ?? course.place,
        courseId,
      }));
      const created = await tx.lesson.createManyAndReturn({ data: rows });
      await announce(
        tx,
        courseId,
        course.name + ' có ' + rows.length + ' buổi học mới từ ' + vnTime(rows[0].startAt) + '.',
      );
      return created.sort((a, b) => +a.startAt - +b.startAt);
    });
  }

  @Patch('lessons/:id')
  async patchLesson(@Req() { user }: Request, @Param('id') id: string, @Body() body: unknown) {
    teacher(user);
    const { allowOverlap, scope, title, place, ...change } = parseInput(lessonPatch, body);
    return db.$transaction(
      async (tx) => {
        await lockSchedule(tx, user);
        const anchor = await tx.lesson.findUnique({ where: { id } });
        if (!anchor) throw new NotFoundException('Không tìm thấy buổi học.');
        const { courseId, seriesId } = anchor;
        const course = await lockCourse(tx, courseId);
        const group =
          scope === 'future' && seriesId
            ? await tx.lesson.findMany({
                where: { courseId, seriesId, startAt: { gte: anchor.startAt } },
                orderBy: { startAt: 'asc' },
              })
            : [anchor];
        const rows = revise(group, anchor, change, scope);
        if (!allowOverlap)
          await checkSchedule(
            tx,
            rows,
            rows.map((row) => row.id),
          );
        const updated = [];
        for (const row of rows) {
          const { startAt, endAt, cancelled } = row;
          updated.push(
            await tx.lesson.update({
              where: { id: row.id },
              data: { startAt, endAt, cancelled, place, title },
            }),
          );
        }
        const action =
          change.cancelled === true ? 'Hủy' : change.cancelled === false ? 'Khôi phục' : 'Đổi lịch';
        await announce(
          tx,
          courseId,
          course.name +
            ' · ' +
            action +
            ' ' +
            rows.length +
            ' buổi từ ' +
            vnTime(rows[0].startAt) +
            '.',
        );
        return updated;
      },
      { timeout: 20000 },
    );
  }

  @Get(':id/attendance')
  async report(@Req() { user }: Request, @Param('id') courseId: string, @Query() query: unknown) {
    await member(user, courseId);
    const { startAt } = period(query);
    const student = user.role === 'student';
    const roster = await db.member.findMany({
      where: {
        courseId,
        status: 'active',
        ...(student ? { userId: user.id, course: { archived: false } } : {}),
      },
      select: { user: { select: identity } },
      orderBy: { user: { name: 'asc' } },
    });
    if (student && !roster.length) throw new ForbiddenException('Bạn chưa có quyền truy cập lớp này.');
    const students = roster.map((row) => row.user);
    const ids = students.map((row) => row.id);
    const lessons = await db.lesson.findMany({
      where: { courseId, startAt, cancelled: false },
      orderBy: { startAt: 'asc' },
    });
    const records = await db.attendance.findMany({
      where: { lessonId: { in: lessons.map((row) => row.id) }, userId: { in: ids } },
    });
    return { lessons, students, records, summary: summarize(ids, lessons, records) };
  }

  @Post('lessons/:id/attendance')
  async mark(@Req() { user }: Request, @Param('id') lessonId: string, @Body() body: unknown) {
    teacher(user);
    const { records } = parseInput(recordInput, body);
    return db.$transaction(async (tx) => {
      const lesson = await tx.lesson.findUnique({
        where: { id: lessonId },
        select: { courseId: true },
      });
      if (!lesson) throw new NotFoundException('Không tìm thấy buổi học.');
      const { courseId } = lesson;
      await lockCourse(tx, courseId);
      const current = await tx.lesson.findUnique({ where: { id: lessonId } });
      if (!current || current.cancelled)
        throw new BadRequestException('Buổi học đã hủy. Không thể điểm danh.');
      const roster = await tx.member.findMany({
        where: { courseId, status: 'active' },
        select: { userId: true },
      });
      const ids = records.map((row) => row.userId);
      if (
        !validRoster(
          roster.map((row) => row.userId),
          ids,
        )
      )
        throw new BadRequestException('Danh sách điểm danh bị trùng hoặc có học sinh ngoài lớp.');
      await tx.attendance.deleteMany({ where: { lessonId, userId: { in: ids } } });
      const marks = records.flatMap(({ status, userId, note }) =>
        status ? [{ status, lessonId, userId, note }] : [],
      );
      if (marks.length) await tx.attendance.createMany({ data: marks });
      return { saved: marks.length };
    });
  }
}

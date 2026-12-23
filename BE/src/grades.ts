import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import ExcelJS from 'exceljs';
import { Signed } from './auth';
import { db, teacher, member } from './core';
import { sendSheet } from './files';

function interval(from?: string, to?: string) {
  const day = z.iso.date();
  const gte = from ? new Date(day.parse(from) + 'T00:00:00+07:00') : undefined;
  const lte = to ? new Date(day.parse(to) + 'T23:59:59.999+07:00') : undefined;
  if (gte && lte && gte > lte) throw new BadRequestException('Khoảng ngày không hợp lệ.');
  return { gte, lte };
}
const identity = { id: true, name: true, username: true };
const d = (s: Date) => s.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
const label: Record<string, string> = {
  assigned: 'Chưa nộp',
  pending: 'Chờ chấm',
  waiting: 'Chờ chốt điểm',
  graded: 'Chưa công bố',
  published: 'Đã công bố',
  exempt: 'Miễn',
  present: 'Có mặt',
  late: 'Đi muộn',
  excused: 'Nghỉ có phép',
  absent: 'Vắng',
};
@Controller()
export class GradesController {
  @Get('home') async home(@Req() { user: u }: Signed) {
    const isTeacher = u.role === 'teacher';
    const courses = await db.course.findMany({
      where: {
        archived: false,
        ...(!isTeacher ? { members: { some: { userId: u.id, status: 'active' } } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        description: true,
        level: true,
        mode: true,
        place: true,
        startAt: true,
        endAt: true,
        archived: true,
        code: isTeacher,
        approval: true,
        _count: { select: { members: { where: { status: 'active' } } } },
      },
    });
    const ids = courses.map((c) => c.id);
    const today = new Date(Date.now() + 25200000).toISOString().slice(0, 10);
    const where = { courseId: { in: ids }, ...(!isTeacher ? { userId: u.id } : {}) };
    const [studentCount, lessons, grades, notices, materials, requests] = await Promise.all([
      isTeacher ? db.user.count({ where: { role: 'student', locked: false } }) : 0,
      db.lesson.findMany({
        where: { courseId: { in: ids }, cancelled: false, startAt: { gte: interval(today).gte } },
        orderBy: { startAt: 'asc' },
        take: 20,
      }),
      db.grade.findMany({
        where: { ...where, status: { not: 'exempt' } },
        select: {
          source: true,
          sourceId: true,
          courseId: true,
          title: true,
          dueAt: true,
          score: true,
          status: true,
        },
        orderBy: { updatedAt: 'desc' },
      }),
      db.notice.findMany({
        where: { userId: u.id, OR: [{ courseId: null }, { courseId: { in: ids } }] },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      db.workMaterial.findMany({
        where: { courseIds: { hasSome: ids }, hidden: false },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { title: true, id: true, createdAt: true, courseIds: true },
      }),
      isTeacher ? db.member.count({ where: { status: 'pending', courseId: { in: ids } } }) : 0,
    ]);
    return {
      studentCount,
      courses,
      lessons,
      grades: grades.map((g) => (!isTeacher && g.status !== 'published' ? { ...g, score: null } : g)),
      notices,
      materials: materials.map((m) => ({
        ...m,
        courseIds: m.courseIds.filter((id) => ids.includes(id)),
      })),
      requests,
    };
  }
  @Post('notifications/read') async seen(@Req() r: Signed) {
    return db.notice.updateMany({ where: { userId: r.user.id }, data: { seen: true } });
  }
  @Post('grades/:id/weights') async weights(
    @Param('id') id: string,
    @Req() r: Signed,
    @Body() b: unknown,
  ) {
    teacher(r.user);
    await db.course.findUniqueOrThrow({ where: { id } });
    const { weights } = z.object({ weights: z.record(z.string(), z.number().min(0).max(100)) }).parse(b);
    const total = Object.values(weights).reduce((a, b) => a + b, 0);
    if (
      Object.keys(weights).some((k) => !['Bài tập', 'Kiểm tra', 'Giữa kỳ', 'Cuối kỳ'].includes(k)) ||
      Math.abs(total - 100) > 0.00001
    )
      throw new BadRequestException('Tổng trọng số phải bằng 100%.');
    const key = 'weights:' + id;
    return db.setting.upsert({
      where: { key },
      create: { key, value: weights },
      update: { value: weights },
    });
  }
  @Get('grades/:id') async grades(
    @Param('id') courseId: string,
    @Req() { user: u }: Signed,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    await member(u, courseId);
    const isTeacher = u.role === 'teacher';
    const self = isTeacher ? {} : { userId: u.id },
      span = interval(from, to);
    const [members, grades, weights, lessons] = await Promise.all([
      db.member.findMany({
        where: { courseId, ...self, status: { in: ['active', 'removed'] } },
        select: { user: { select: identity }, status: true },
      }),
      db.grade.findMany({
        where: { courseId, ...self, createdAt: span },
        orderBy: { createdAt: 'asc' },
      }),
      db.setting.findUnique({ where: { key: 'weights:' + courseId } }),
      db.lesson.findMany({
        where: { courseId, cancelled: false, startAt: span },
        orderBy: { startAt: 'asc' },
      }),
    ]);
    const records = await db.attendance.findMany({
      where: { lessonId: { in: lessons.map((l) => l.id) }, ...self },
    });
    const students = members
      .filter(
        (m) =>
          m.status === 'active' ||
          grades.some((g) => g.userId === m.user.id) ||
          records.some((a) => a.userId === m.user.id),
      )
      .map((m) => ({ ...m.user, status: m.status }));
    return {
      students,
      weights: weights?.value || {},
      lessons,
      records,
      grades: grades.map((g) =>
        isTeacher || g.status === 'published' ? g : { ...g, score: null, comment: '' },
      ),
    };
  }
  @Get('grades/:id/export') async export(
    @Param('id') id: string,
    @Req() r: Signed,
    @Res() res: Response,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    teacher(r.user);
    const { students, grades, lessons, records } = await this.grades(id, r, from, to);
    const wb = new ExcelJS.Workbook(),
      sheet = wb.addWorksheet('Bảng điểm'),
      roll = wb.addWorksheet('Điểm danh');
    sheet.addRow([
      'Họ tên',
      'Tài khoản',
      'Bài',
      'Nhóm điểm',
      'Ngày giao',
      'Điểm / 10',
      'Trạng thái',
      'Nhận xét',
    ]);
    roll.addRow(['Họ tên', 'Tài khoản', 'Buổi học', 'Ngày giờ', 'Trạng thái', 'Ghi chú']);
    for (const s of students) {
      for (const g of grades.filter((g) => g.userId === s.id))
        sheet.addRow([
          s.name,
          s.username,
          g.title,
          g.category,
          d(g.createdAt),
          g.score,
          label[g.status],
          g.comment,
        ]);
      for (const l of lessons) {
        const a = records.find((a) => a.userId === s.id && a.lessonId === l.id);
        roll.addRow([
          s.name,
          s.username,
          l.title,
          d(l.startAt),
          a ? label[a.status] : 'Chưa điểm danh',
          a?.note || '',
        ]);
      }
    }
    for (const sh of wb.worksheets) {
      sh.columns.forEach((c) => (c.width = 25));
      sh.getRow(1).font = { bold: true, color: { argb: 'FFAE3527' } };
      sh.views = [{ state: 'frozen', ySplit: 1 }];
    }
    sendSheet(res, await wb.xlsx.writeBuffer(), 'ChunKai-bao-cao');
  }
}

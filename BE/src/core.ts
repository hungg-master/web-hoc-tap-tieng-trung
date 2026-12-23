import 'dotenv/config';
import { PrismaClient, Prisma } from '@prisma/client';
import { ForbiddenException, BadRequestException } from '@nestjs/common';
export const db = new PrismaClient();
export type User = {
  id: string;
  name: string;
  username: string;
  role: 'teacher' | 'student';
  email: string | null;
};
export const safe = { id: true, name: true, username: true, email: true, role: true } as const;
export function teacher(u: User) {
  if (u?.role !== 'teacher') throw new ForbiddenException('Chỉ giáo viên có quyền thực hiện.');
}
export async function member(u: User, courseId: string) {
  if (u.role === 'teacher') return;
  if (
    !courseId ||
    !(await db.member.findFirst({
      where: { userId: u.id, courseId, status: 'active', course: { archived: false } },
    }))
  )
    throw new ForbiddenException('Bạn chưa có quyền truy cập lớp này.');
}
export async function notify(userIds: string[], text: string, page: string, courseId?: string) {
  if (userIds.length)
    await db.notice.createMany({
      data: [...new Set(userIds)].map((userId) => ({ userId, text, page, courseId })),
    });
}
export async function fileAccess(u: User, ids: string[]) {
  if (!ids.length) return;
  const all = [...new Set(ids)];
  if ((await db.upload.count({ where: { id: { in: all }, ownerId: u.id } })) !== all.length)
    throw new BadRequestException('Tệp không thuộc tài khoản của bạn.');
}
export type Mark = {
  userId: string;
  courseId: string;
  source: 'exam' | 'work';
  sourceId: string;
  title: string;
  category: string;
  status: string;
  score?: number | null;
  comment?: string;
  dueAt?: Date | null;
};
export async function recordGrade(mark: Mark, tx: Prisma.TransactionClient = db) {
  const { userId, source, sourceId } = mark;
  await tx.grade.upsert({
    where: { source_sourceId_userId: { source, sourceId, userId } },
    create: mark,
    update: mark,
  });
}

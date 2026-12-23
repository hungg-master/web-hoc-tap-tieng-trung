import {
  BadRequestException as Bad,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
  Req,
  Res,
  Param,
  UnauthorizedException as Denied,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import nodemailer from 'nodemailer';
import { db, safe, teacher, User } from './core';
import { localLogin, identify, hashPassword, matchesToken } from './rules';

export type Signed = Request & { user: User };
const digest = (s: string) => createHash('sha256').update(s).digest('hex');
const token = () => randomBytes(24).toString('base64url');
const cookie = 'ck_session';
const getToken = (r: Request) =>
  digest(
    (r.headers.cookie || '')
      .split(';')
      .map((s) => s.trim())
      .find((x) => x.startsWith(cookie + '='))
      ?.slice(cookie.length + 1) || '',
  );
const local = process.env.NODE_ENV !== 'production' && process.env.LOCAL_DEMO === 'true';
const smtp = !!process.env.SMTP_HOST;
const registration = async () =>
  (await db.setting.findUnique({ where: { key: 'signup' } }))?.value !== false;
const password = z.string().min(8, 'Cần ít nhất 8 ký tự.').max(128);
const name = z.string().trim().min(2, 'Vui lòng nhập họ tên.').max(90);
const email = z.string().trim().toLowerCase().email('Email không hợp lệ.').max(160);
const row = z.object({
  name,
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9._-]{3,50}$/,
      'Tên đăng nhập gồm 3–50 chữ không dấu, số, dấu chấm, gạch dưới hoặc gạch ngang.',
    ),
  email: email.nullish(),
  existingId: z.string().optional(),
});
const issue = (type: string, code: string) => ({
  codeHash: digest(code),
  codeType: type,
  codeUntil: new Date(Date.now() + (type === 'activation' ? 48 : 1) * 3600000),
});
const cleared = { codeHash: null, codeType: null, codeUntil: null };

export async function session(req: Request, res: Response, next: NextFunction) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const origins = (process.env.WEB_ORIGIN || 'http://localhost:3000').split(',').map((x) => x.trim());
    if (req.get('x-chunkai') !== 'web' || (req.get('origin') && !origins.includes(req.get('origin')!)))
      return res.status(403).json({ message: 'Nguồn yêu cầu không hợp lệ.' });
  }
  if (/^\/api\/(health|auth\/(options|login|register|forgot|redeem|demo|logout))$/.test(req.path))
    return next();
  if (
    process.env.NODE_ENV !== 'production' &&
    req.method === 'GET' &&
    /^\/api\/docs(?:\/|$|-json$|-yaml$)/.test(req.path)
  )
    return next();
  const existing = await db.session.findUnique({
    where: { token: getToken(req) },
    include: { user: { select: { ...safe, locked: true, verified: true } } },
  });
  if (!existing || existing.until <= new Date() || existing.user.locked)
    return res.status(401).json({ message: 'Vui lòng đăng nhập lại.' });
  (req as Signed).user = existing.user as User;
  next();
}
async function start(res: Response, id: string) {
  const value = token(),
    maxAge = 7 * 86400000;
  const user = await db.user.findUniqueOrThrow({
    where: { id },
    select: { ...safe, locked: true, verified: true },
  });
  if (user.locked) throw new Denied('Tài khoản đang bị khóa.');
  await db.session.create({
    data: { token: digest(value), userId: id, until: new Date(Date.now() + maxAge) },
  });
  res.cookie(cookie, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge,
    path: '/api',
  });
  return user;
}
async function mail(to: string, code: string) {
  if (!smtp) {
    if (local) return { devCode: code };
    throw new ServiceUnavailableException('Chưa cấu hình email. Liên hệ giáo viên.');
  }
  const port = Number(process.env.SMTP_PORT || 587);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST!,
    port,
    secure: port === 465,
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  });
  await transport.sendMail({
    from: process.env.MAIL_FROM,
    to,
    subject: 'ChunKai · Xác nhận tài khoản',
    text: 'Mã dùng một lần của bạn là ' + code + '. Mã có hiệu lực trong một giờ.',
  });
  return {};
}
@Controller()
export class AuthController {
  @Get('health') async health() {
    await db.$queryRaw`SELECT 1`;
    return { ok: true };
  }
  @Get('me') me(@Req() r: Signed) {
    return r.user;
  }
  @Get('auth/options') async options() {
    return { registration: await registration(), demo: local, email: smtp };
  }
  @Post('auth/demo') async demo(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    if (!local) throw new ForbiddenException();
    const { role } = z.object({ role: z.enum(['student', 'teacher']) }).parse(body);
    const account = await db.user.findUnique({
      where: { username: role === 'student' ? 'hocvien' : 'giaovien' },
    });
    if (!account || account.role !== role) throw new Bad('Chưa có dữ liệu minh họa.');
    return start(res, account.id);
  }
  @Post('auth/login') async login(@Body() input: unknown, @Res({ passthrough: true }) res: Response) {
    const { login, password } = z
      .object({ login: z.string().trim().toLowerCase().max(160), password: z.string().max(128) })
      .parse(input);
    const user = await db.user.findFirst({
      where: { OR: [{ username: login }, { email: login, verified: true }] },
    });
    if (!user || !(await localLogin(password, user)) || user.codeType === 'verify')
      throw new Denied('Tên đăng nhập hoặc mật khẩu chưa đúng, hoặc tài khoản chưa kích hoạt.');
    return start(res, user.id);
  }
  @Post('auth/logout') async logout(@Req() r: Request, @Res({ passthrough: true }) res: Response) {
    await db.session.deleteMany({ where: { token: getToken(r) } });
    res.clearCookie(cookie, { path: '/api' });
    return { ok: true };
  }
  @Post('auth/register') async signup(@Body() input: unknown) {
    if (!(await registration())) throw new ForbiddenException('Giáo viên đang tắt đăng ký.');
    if (!smtp && !local)
      throw new ServiceUnavailableException('Chưa cấu hình email. Hãy liên hệ giáo viên.');
    const v = z.object({ name, email, password }).parse(input),
      code = token();
    const previous = await db.user.findUnique({ where: { email: v.email } });
    if (previous && previous.codeType !== 'verify')
      throw new Bad('Email đã có tài khoản. Hãy đăng nhập hoặc khôi phục mật khẩu.');
    const values = {
      name: v.name,
      email: v.email,
      hash: await hashPassword(v.password),
      ...issue('verify', code),
    };
    if (previous) {
      const update = await db.user.updateMany({
        where: { id: previous.id, codeType: 'verify', locked: false },
        data: values,
      });
      if (!update.count) throw new Bad('Không thể đăng ký lại.');
    } else
      await db.user.create({ data: { username: 'hs' + randomBytes(5).toString('hex'), ...values } });
    return { ok: true, ...(await mail(v.email, code)) };
  }
  @Post('auth/forgot') async forgot(@Body() input: unknown) {
    const { email: to } = z.object({ email }).parse(input);
    const account = await db.user.findUnique({ where: { email: to } });
    if (!account?.verified || account.locked || (!smtp && !local)) return { ok: true };
    const code = token();
    await db.user.update({ where: { id: account.id }, data: issue('reset', code) });
    return { ok: true, ...(await mail(to, code)) };
  }
  @Post('auth/redeem') async redeem(@Body() input: unknown) {
    const v = z
      .object({ code: z.string().trim().min(10).max(128), password: password.optional() })
      .parse(input);
    const codeHash = digest(v.code),
      user = await db.user.findUnique({ where: { codeHash } });
    if (!user || user.locked || !matchesToken(user.codeHash, user.codeUntil, codeHash, Date.now()))
      throw new Bad('Mã không hợp lệ hoặc đã hết hạn.');
    const verify = user.codeType === 'verify' || user.codeType === 'email';
    if (!verify && !v.password) throw new Bad('Hãy đặt mật khẩu mới.');
    const data = verify ? { verified: true } : { hash: await hashPassword(v.password!) };
    await db.$transaction(async (tx) => {
      const change = await tx.user.updateMany({
        where: { id: user.id, codeHash, codeUntil: { gt: new Date() }, locked: false },
        data: { ...data, ...cleared },
      });
      if (!change.count) throw new Bad('Mã đã sử dụng hoặc hết hạn.');
      if (!verify) await tx.session.deleteMany({ where: { userId: user.id } });
    });
    return { username: user.username };
  }
  @Post('me/email') async changeEmail(@Req() r: Signed, @Body() input: unknown) {
    const v = z.object({ email }).parse(input),
      code = token();
    if (!smtp && !local) throw new ServiceUnavailableException('Chưa cấu hình email.');
    const result = await db.user.updateMany({
      where: { id: r.user.id, verified: false },
      data: { email: v.email, ...issue('email', code) },
    });
    if (!result.count) throw new Bad('Đã có email xác nhận.');
    return { ok: true, ...(await mail(v.email, code)) };
  }
  @Post('me/password') async changePassword(@Req() r: Signed, @Body() input: unknown) {
    const v = z.object({ current: z.string().max(128), password }).parse(input);
    const person = await db.user.findUniqueOrThrow({ where: { id: r.user.id } });
    if (!(await localLogin(v.current, person))) throw new Bad('Mật khẩu hiện tại chưa đúng.');
    await db.user.update({
      where: { id: person.id },
      data: {
        hash: await hashPassword(v.password),
        ...cleared,
        sessions: { deleteMany: { token: { not: getToken(r) } } },
      },
    });
    return { ok: true };
  }
  @Post('settings') async settings(@Req() r: Signed, @Body() input: unknown) {
    teacher(r.user);
    const { registration: value } = z.object({ registration: z.boolean() }).parse(input);
    await db.setting.upsert({
      where: { key: 'signup' },
      create: { key: 'signup', value },
      update: { value },
    });
    return this.options();
  }
  @Get('students') async students(@Req() r: Signed) {
    teacher(r.user);
    const list = await db.user.findMany({
      where: { role: 'student' },
      select: {
        ...safe,
        locked: true,
        verified: true,
        codeType: true,
        members: { select: { courseId: true, status: true } },
      },
      orderBy: { name: 'asc' },
    });
    return list.map(({ codeType, ...u }) => ({
      ...u,
      needsActivation: !!codeType && ['activation', 'verify'].includes(codeType),
    }));
  }
  @Post('students/:id/access') async access(
    @Req() r: Signed,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    teacher(r.user);
    const { action } = z.object({ action: z.enum(['lock', 'unlock', 'reset']) }).parse(body);
    const user = await db.user.findFirstOrThrow({ where: { id, role: 'student' } });
    const code = token();
    await db.user.update({
      where: { id },
      data:
        action === 'reset'
          ? { ...issue('activation', code), hash: null, sessions: { deleteMany: {} } }
          : { locked: action === 'lock', sessions: { deleteMany: {} } },
    });
    return action === 'reset' ? { code } : { ok: true };
  }
  @Post('students/import') async add(@Req() r: Signed, @Body() input: unknown) {
    teacher(r.user);
    const { rows, confirm, courseId } = z
      .object({
        rows: z.array(z.unknown()).min(1).max(500),
        confirm: z.boolean(),
        courseId: z.string().optional(),
      })
      .parse(input);
    if (courseId) await db.course.findFirstOrThrow({ where: { id: courseId, archived: false } });
    const users = await db.user.findMany({ select: safe });
    const used = new Set<string>(),
      output = [];
    for (const raw of rows) {
      const parsed = row.safeParse(raw);
      if (!parsed.success) {
        output.push({ type: 'error', message: parsed.error.issues[0].message });
        continue;
      }
      const v = parsed.data;
      const match = identify(v, users);
      const existing = match.type === 'existing' ? users.find((p) => p.id === match.id) : null;
      const key = existing?.id || v.username;
      if (
        match.type === 'conflict' ||
        existing?.role === 'teacher' ||
        used.has(key) ||
        (v.email && used.has(v.email))
      ) {
        output.push({ type: 'error', message: 'Trùng dòng hoặc thông tin tài khoản mâu thuẫn.' });
        continue;
      }
      used.add(key);
      if (v.email) used.add(v.email);
      if (!confirm || (existing && existing.id !== v.existingId) || (!existing && v.existingId)) {
        output.push({ ...v, ...match, existing: existing?.username, skipped: confirm });
        continue;
      }
      const code = token();
      const id = await db.$transaction(async (tx) => {
        const userId =
          existing?.id ||
          (
            await tx.user.create({
              data: { username: v.username, name: v.name, email: v.email, ...issue('activation', code) },
            })
          ).id;
        if (courseId)
          await tx.member.upsert({
            where: { courseId_userId: { courseId, userId } },
            create: { userId, courseId, status: 'active' },
            update: { status: 'active' },
          });
        return userId;
      });
      output.push({ ...v, type: match.type, id, code: existing ? undefined : code });
    }
    return { rows: output };
  }
}

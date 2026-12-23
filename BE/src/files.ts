import {
  Controller,
  Get,
  Post,
  Req,
  Res,
  Param,
  UploadedFile,
  UseInterceptors,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import { S3Client, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import type { Response } from 'express';
import { db, teacher } from './core';
import { Signed } from './auth';
import { canViewFile } from './rules';
import { canReadExamFile } from './exams';
import { canReadWorkFile } from './work';
import ExcelJS from 'exceljs';

const bucket = process.env.S3_BUCKET;
const s3 = bucket
  ? new S3Client({
      endpoint: process.env.S3_ENDPOINT || undefined,
      region: process.env.AWS_REGION || 'auto',
      forcePathStyle: true,
    })
  : null;
const path = resolve(process.env.UPLOAD_DIR || 'local/uploads');
const max = 25 * 1024 * 1024;
const upload = (file = 'file', size = max) =>
  FileInterceptor(file, { limits: { fileSize: size, files: 1 } });
const types: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  xls: 'application/vnd.ms-excel',
  ppt: 'application/vnd.ms-powerpoint',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  webm: 'audio/webm',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
};
export function sendSheet(res: Response, data: ArrayBuffer, name: string) {
  res.setHeader('Content-Disposition', 'attachment; filename="' + name + '.xlsx"');
  res.type(types.xlsx).send(Buffer.from(data));
}
@Controller()
export class FileController {
  @Post('files')
  @UseInterceptors(upload())
  async store(@Req() r: Signed, @UploadedFile() f: Express.Multer.File) {
    if (!f?.size) throw new BadRequestException('Tệp trống.');
    const decoded = Buffer.from(f.originalname, 'latin1').toString('utf8');
    const name = (decoded.includes('�') ? f.originalname : decoded)
      .replace(/[\\/\r\n]/g, '_')
      .slice(-180);
    const kind = await fileTypeFromBuffer(f.buffer).catch(() => undefined);
    const ext = name.toLowerCase().split('.').at(-1)!;
    const mime = types[ext];
    const office = ['xls', 'doc', 'ppt'].includes(ext) && kind?.ext === 'cfb';
    const media =
      mime?.startsWith('audio/') &&
      ['webm', 'mp4', 'm4a', 'ogg', 'opus', 'aac', 'wav', 'mp3'].includes(kind?.ext || '') &&
      types[kind!.ext] === mime;
    if (!mime || (!office && !media && kind?.mime !== mime))
      throw new BadRequestException('Định dạng chưa hỗ trợ hoặc phần mở rộng không khớp nội dung tệp.');
    const file = await db.upload.create({
      data: { name, mime, size: f.size, ownerId: r.user.id },
      select: { id: true, mime: true, size: true, name: true },
    });
    try {
      if (s3)
        await s3.send(
          new PutObjectCommand({ Bucket: bucket, Key: file.id, Body: f.buffer, ContentType: mime }),
        );
      else {
        await mkdir(path, { recursive: true });
        await writeFile(resolve(path, file.id), f.buffer, { flag: 'wx' });
      }
      return file;
    } catch (e) {
      await db.upload.delete({ where: { id: file.id } });
      throw e;
    }
  }
  @Get('files/:id') async read(@Param('id') id: string, @Req() r: Signed, @Res() res: Response) {
    if (r.user.role !== 'teacher') {
      const work = await canReadWorkFile(r.user, id);
      if (!canViewFile(r.user.role, work, !work && (await canReadExamFile(r.user, id))))
        throw new ForbiddenException('Không có quyền xem tệp.');
    }
    const f = await db.upload.findUniqueOrThrow({ where: { id } });
    const data = s3
      ? Buffer.from(
          await (
            await s3.send(new GetObjectCommand({ Bucket: bucket, Key: id }))
          ).Body!.transformToByteArray(),
        )
      : await readFile(resolve(path, f.id));
    const disposition =
      r.query.download || !(/^(image|audio)\//.test(f.mime) || f.mime === types.pdf)
        ? 'attachment'
        : 'inline';
    res.setHeader(
      'Content-Disposition',
      disposition + "; filename*=UTF-8''" + encodeURIComponent(f.name),
    );
    res.type(f.mime);
    res.setHeader('Accept-Ranges', 'bytes');
    const match = /^bytes=(\d+)-(\d*)$/.exec(r.headers.range || '');
    if (match) {
      const start = Number(match[1]),
        end = match[2] ? Math.min(data.length - 1, Number(match[2])) : data.length - 1;
      if (start > end) return res.status(416).end();
      res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + data.length);
      return res.status(206).send(data.subarray(start, end + 1));
    }
    res.send(data);
  }
  @Get('students/template') async template(@Req() r: Signed, @Res() res: Response) {
    teacher(r.user);
    const wb = new ExcelJS.Workbook(),
      sh = wb.addWorksheet('Học sinh');
    sh.addRow(['Họ tên', 'Tên đăng nhập', 'Email (không bắt buộc)']);
    sh.columns.forEach((c) => (c.width = 32));
    sh.getRow(1).font = { bold: true };
    sendSheet(res, await wb.xlsx.writeBuffer(), 'ChunKai-mau-hoc-sinh');
  }
  @Post('students/parse')
  @UseInterceptors(upload('file', 2 * 1024 * 1024))
  async parse(@Req() r: Signed, @UploadedFile() f: Express.Multer.File) {
    teacher(r.user);
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(f.buffer as any);
      const sh = wb.worksheets[0];
      if (sh.rowCount > 501 || sh.rowCount < 2) throw new Error();
      const rows: { name: string; username: string; email: string | null }[] = [];
      sh.eachRow((row, n) => {
        if (n > 1)
          rows.push({
            name: row.getCell(1).text.trim(),
            username: row.getCell(2).text.trim(),
            email: row.getCell(3).text.trim() || null,
          });
      });
      return rows;
    } catch {
      throw new BadRequestException('Hãy dùng file .xlsx theo mẫu, có từ 1 đến 500 học sinh.');
    }
  }
}

import 'dotenv/config';
import { db, recordGrade, User, notify } from '../src/core';
import { ExamsController } from '../src/exams';
import { WorkController } from '../src/work';
import { hashPassword } from '../src/rules';
import { randomBytes } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import ExcelJS from 'exceljs';

async function seed() {
  const url = new URL(process.env.DATABASE_URL!);
  if (
    process.env.NODE_ENV === 'production' ||
    process.env.LOCAL_DEMO !== 'true' ||
    url.hostname !== '127.0.0.1' ||
    (url.searchParams.get('schema') || 'public') !== 'public'
  )
    throw Error('Chỉ tạo dữ liệu mẫu trên máy cục bộ.');
  if (await db.user.count()) {
    console.log('Đã có tài khoản, giữ nguyên dữ liệu.');
    return;
  }
  const demoPw = randomBytes(14).toString('base64url');
  const hash = await hashPassword(demoPw);
  const user = (await db.user.create({
    data: { name: 'Cô Mai Anh', username: 'giaovien', hash, role: 'teacher' },
  })) as User;
  const first = ['Nguyễn', 'Đặng', 'Trần', 'Lê', 'Phạm', 'Đỗ', 'Hoàng', 'Vũ'],
    last = [
      'Minh Anh',
      'Bảo An',
      'Hoài Nam',
      'Vân Khánh',
      'Hà My',
      'Quốc Bảo',
      'Tuấn Kiệt',
      'Gia Hân',
      'Hoàng Minh',
      'Đức Huy',
      'Thảo Chi',
      'Trà Giang',
      'Diệu Linh',
      'Nhật Vy',
      'Quỳnh Anh',
      'Minh Châu',
    ];
  const students = await db.user.createManyAndReturn({
    data: first.flatMap((f, k) =>
      last.map((l, j) => ({
        username: k + j === 0 ? 'hocvien' : 'hv' + (1000 + k * 16 + j),
        name: f + ' ' + l,
        hash: k + j === 0 ? hash : null,
      })),
    ),
  });
  const all = students.sort((a, b) => a.username.localeCompare(b.username));
  const today = new Date(Date.now() + 25200000).toISOString().slice(0, 10);
  const when = (hour: string, offset = 0) =>
    new Date(+new Date(today + 'T' + hour + ':00+07:00') + offset * 86400000);
  const courses = [
    'HSK 2 · Hoa Mai',
    'Giao tiếp cơ bản',
    'HSK 4 · Luyện thi',
    'HSK 1 · Mùa xuân',
    'HSK 3 · Đọc hiểu',
    'Giao tiếp nâng cao',
  ];
  const sizes = [18, 16, 22, 22, 26, 24],
    places = ['Phòng 201', 'Trực tuyến', 'Phòng 102', 'Phòng 201', 'Phòng 102', 'Phòng 202'];
  const wk = new WorkController(),
    exam = new ExamsController();
  const dueAt = when('21:00', 7).toISOString();
  let pos = 0;
  const uploadDir = process.env.UPLOAD_DIR || 'local/uploads';
  mkdirSync('local', { recursive: true });
  mkdirSync(uploadDir, { recursive: true });
  writeFileSync(
    'local/demo.txt',
    'ChunKai · Chỉ dùng để thử trên máy này.\nTài khoản giaovien hoặc hocvien\nMật khẩu ' +
      demoPw +
      '\n',
    { mode: 0o600 },
  );
  for (const [i, title] of courses.entries()) {
    const course = await db.course.create({
      data: {
        name: title,
        code: 'CHUNKAI' + (i + 1),
        level: title.split(' · ')[0],
        place: places[i],
        mode: i === 1 ? 'online' : 'offline',
        createdAt: new Date(Date.now() - i * 1000),
      },
    });
    const roster = all.slice(pos, pos + sizes[i]);
    pos += sizes[i];
    await db.member.createMany({
      data: roster.map((s) => ({ userId: s.id, courseId: course.id, status: 'active' })),
    });
    const start = ['14:00', '16:30', '19:00'][i % 3],
      end = ['15:30', '18:00', '20:30'][i % 3];
    await db.lesson.createMany({
      data: [0, 7, 14, 21].map((n) => ({
        courseId: course.id,
        seriesId: course.id,
        title: i === 0 ? 'Bài 6 · Học tập' : 'Bài 3 · Hội thoại',
        startAt: when(start, n + (i > 2 ? 1 : 0)),
        endAt: when(end, n + (i > 2 ? 1 : 0)),
        place: places[i],
      })),
    });
    if (i > 2) continue;
    const task = await wk.assign(
      { user },
      {
        courseId: course.id,
        title: ['Bài 6 · Viết chữ Hán', 'Bài 3 · Giới thiệu bản thân', 'Đề đọc hiểu số 2'][i],
        kind: 'text',
        instructions: [
          'Đặt câu với từ 学习 trong tiếng Trung.',
          'Viết một đoạn tự giới thiệu ngắn bằng tiếng Trung.',
          'Dịch câu 今天我去图书馆看书。',
        ][i],
        dueAt,
      },
    );
    for (let j = 1; j <= [5, 4, 3][i]; j++)
      await wk.submit({ user: roster[j] as User }, task.id, {
        answer: ['我喜欢学习汉语。', '你好，我是越南人。', 'Hôm nay tôi đến thư viện đọc sách.'][i],
      });
    const graded = await wk.assign(
      { user },
      {
        courseId: course.id,
        title: 'Bài 1 · Chào hỏi',
        kind: 'text',
        instructions: 'Viết lời chào bằng tiếng Trung.',
        dueAt,
      },
    );
    for (let j = 0; j < 3; j++) {
      const submission = await wk.submit({ user: roster[j] as User }, graded.id, {
        answer: '老师，你好！',
      });
      await wk.grade({ user }, submission.id, {
        score: [8, 9, 7.6][j],
        comment: 'Tốt! Em chú ý thêm thanh điệu nhé.',
        publish: true,
      });
    }
    if (i === 0) {
      const questions = [
        {
          type: 'single',
          prompt: '学校 (xuéxiào) có nghĩa là gì?',
          points: 4,
          options: ['Thư viện', 'Trường học', 'Bệnh viện'],
          correct: ['Trường học'],
          skill: 'Từ vựng',
          hsk: 'HSK 1',
        },
        {
          type: 'fill',
          prompt: 'Điền từ còn thiếu trong câu 我___中国人。 (Tôi là người Trung Quốc.)',
          points: 3,
          correct: ['是'],
          skill: 'Ngữ pháp',
        },
        { type: 'translate', prompt: 'Dịch câu 我喜欢学习汉语。 sang tiếng Việt.', points: 3 },
      ];
      const draft = await exam.saveDraft({ user }, { title: 'Kiểm tra từ vựng · Bài 6', questions });
      await db.bankQuestion.createMany({
        data: (draft.questions as any[]).map((content: any) => ({ content })),
      });
      await exam.assign({ user }, draft.id, {
        courseIds: [course.id],
        opensAt: when('08:00', -1).toISOString(),
        closesAt: dueAt,
        duration: 30,
        limit: 3,
      });
      const wb = new ExcelJS.Workbook(),
        sh = wb.addWorksheet('Từ vựng');
      sh.addRows([
        ['Hán tự', 'Pinyin', 'Nghĩa'],
        ['学校', 'xuéxiào', 'Trường học'],
        ['学习', 'xuéxí', 'Học tập'],
        ['汉语', 'Hànyǔ', 'Tiếng Trung'],
        ['学生', 'xuésheng', 'Học sinh'],
      ]);
      sh.columns.forEach((c) => (c.width = 23));
      const data = Buffer.from(await wb.xlsx.writeBuffer());
      const file = await db.upload.create({
        data: {
          name: 'Từ vựng bài 6.xlsx',
          mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          size: data.length,
          ownerId: user.id,
        },
      });
      writeFileSync(resolve(uploadDir, file.id), data);
      await db.workMaterial.create({
        data: {
          title: 'Bài 6 · Từ vựng trường học',
          lesson: 'Bài 6',
          folder: 'Ôn tập',
          courseIds: [course.id],
          fileIds: [file.id],
        },
      });
      await notify(
        roster.map((s) => s.id),
        'Tài liệu mới · Từ vựng trường học',
        'materials',
        course.id,
      );
    }
  }
  console.log('Đã tạo lớp và tài khoản thử nghiệm. Xem BE/local/demo.txt.');
}
seed()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());

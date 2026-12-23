import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';

// Repeated silent MPEG-1 Layer III frames (128 kb/s, 44.1 kHz) exercise the real file transport.
function sample() {
  const data = Buffer.alloc(5 * 1024 * 1024);
  for (let i = 0; i + 417 <= data.length; i += 417) data.writeUInt32BE(0xfffb9000, i);
  return new Blob([data], { type: 'audio/mpeg' });
}

export async function concurrentExam(admin, client) {
  const course = await admin('/classes', { name: 'Lớp kiểm thử 40 học sinh' });
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Lớp');
  sheet.addRow(['Họ tên', 'Tên đăng nhập', 'Email']);
  for (let i = 1; i <= 40; i++) sheet.addRow(['Trần Anh', 'qa' + i, '']);
  const form = new FormData();
  form.set('file', new Blob([await book.xlsx.writeBuffer()]), 'lop.xlsx');
  const rows = await admin('/students/parse', form);
  const result = await admin('/students/import', { rows, courseId: course.id, confirm: true });
  assert.equal(result.rows.length, 40);
  const repeat = await admin('/students/import', { rows, courseId: course.id, confirm: false });
  assert(repeat.rows.every((r) => r.type === 'existing'));
  const learners = await Promise.all(
    result.rows.map(async (r) => {
      const request = client();
      await request('/auth/redeem', { code: r.code, password: 'Temporary123' });
      await request('/auth/login', { login: r.username, password: 'Temporary123' });
      return request;
    }),
  );
  const files = [];
  for (let i = 1; i <= 5; i++) {
    const data = new FormData();
    data.set('file', sample(), 'Nghe ' + i + '.mp3');
    files.push(await admin('/files', data));
  }
  const draft = await admin('/exams/drafts', {
    title: 'Luyện nghe',
    questions: files.map((file, i) => ({
      type: 'listen',
      audioId: file.id,
      prompt: 'Nghe câu ' + (i + 1),
      options: ['你好', '再见'],
      correct: ['你好'],
      points: 2,
    })),
  });
  const [assignment] = await admin('/exams/drafts/' + draft.id + '/assign', {
    courseIds: [course.id],
    opensAt: new Date(Date.now() - 30000).toISOString(),
    closesAt: new Date(Date.now() + 3600000).toISOString(),
  });
  const route = '/exams/assignments/' + assignment.id;
  await learners[0]('/files/' + files[0].id, null, 403);
  const start = Date.now();
  const attempts = await Promise.all(learners.map((r) => r(route + '/start', {})));
  assert.equal(new Set(attempts.map((a) => a.id)).size, 40);
  for (const f of files) {
    await Promise.all(
      learners.map(async (r) => assert.equal((await r('/files/' + f.id)).length, f.size)),
    );
  }
  await Promise.all(
    learners.map(async (r, i) => {
      const path = '/exams/attempts/' + attempts[i].id;
      await r(path, { answers: Array(5).fill(i % 2 ? '你好' : '再见'), revision: 0 }, 200, 'PUT');
      await r(path + '/submit', {});
      await r(path + '/submit', {});
    }),
  );
  const finish = Date.now();
  assert.equal((await admin(route + '/publish', {})).count, 40);
  const grades = await Promise.all(learners.map((r) => r('/grades/' + course.id)));
  for (const [i, one] of grades.entries()) {
    assert.equal(one.grades.length, 1);
    assert.equal(one.grades[0].score, i % 2 ? 10 : 0);
  }
  console.log(
    'OK · 40 concurrent sessions, 5 × 5 MiB MP3 per student, saves, repeated submits, 40 isolated grades · ' +
      (finish - start) +
      ' ms',
  );
}

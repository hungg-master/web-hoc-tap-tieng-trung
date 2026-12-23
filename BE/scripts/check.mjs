import assert from 'node:assert/strict';
import { concurrentExam } from './load.mjs';
export async function verify(base) {
  assert.equal(
    base,
    'http://127.0.0.1:4011/api',
    'Cần đặt API_URL đến máy chủ kiểm thử riêng trên cổng 4011.',
  );
  function client() {
    let cookie = '';
    return async (path, body, expected = 200, method) => {
      const file = body instanceof FormData;
      const res = await fetch(base + path, {
        headers: {
          cookie,
          'x-chunkai': 'web',
          ...(!file ? { 'content-type': 'application/json' } : {}),
        },
        method: method || (body ? 'POST' : 'GET'),
        body: file ? body : body ? JSON.stringify(body) : undefined,
      });
      if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
      const result = res.headers.get('content-type')?.includes('json')
        ? await res.json()
        : Buffer.from(await res.arrayBuffer());
      if (Array.isArray(expected)) {
        assert.ok(expected.includes(res.status), path + ' ' + res.status);
        return res.status;
      }
      if (!res.ok || expected !== 200)
        assert.equal(
          res.status,
          expected,
          path + ' ' + res.status + ' ' + JSON.stringify(result).slice(0, 250),
        );
      return result;
    };
  }
  const a = client(),
    b = client(),
    c = client();
  await a('/auth/demo', { role: 'teacher' });
  await b('/auth/demo', { role: 'student' });
  const teacher = await a('/me'),
    student = await b('/me');
  assert.equal(teacher.role, 'teacher');
  assert.equal(student.role, 'student');
  await b('/students', null, 403);
  await verifyClassSchedule(a, b, student.id);
  const suffix = String(Date.now());
  const course = await a('/classes', { name: 'QA ' + suffix, level: 'HSK 2', approval: true });
  await a('/classes/' + course.id + '/members', { userId: student.id, status: 'active' });
  const row = { name: 'Nguyễn Vân', username: 'v' + suffix };
  await a('/settings', { registration: false });
  await c(
    '/auth/register',
    { name: 'Thử nghiệm', email: 'test@example.org', password: 'Password123' },
    403,
  );
  const added = await a('/students/import', { rows: [row], confirm: true });
  const second = await a('/students/import', { rows: [row], confirm: false });
  assert.equal(second.rows[0].type, 'existing');
  const code = added.rows[0].code;
  await c('/auth/redeem', { code, password: 'NewPassword123' });
  await c('/auth/redeem', { code, password: 'NewPassword123' }, 400);
  await c('/auth/login', { login: row.username, password: 'NewPassword123' });
  assert.equal((await c('/classes/join', { code: course.code })).status, 'pending');
  await a('/settings', { registration: true });
  const startAt = new Date(Date.now() + 86400000).toISOString();
  const endAt = new Date(Date.now() + 90000000).toISOString();
  const [lesson] = await a('/classes/' + course.id + '/lessons', { title: 'Phát âm', startAt, endAt });
  for (const get of [a, b]) {
    const listed = (await get('/classes')).find((item) => item.id === course.id);
    assert.equal(listed._count.lessons, 1);
    assert.deepEqual(listed.lessons, [{ startAt, endAt }]);
  }
  await a('/classes/lessons/' + lesson.id + '/attendance', {
    records: [{ userId: student.id, status: 'late' }],
  });
  const attendance = await b('/classes/' + course.id + '/attendance');
  assert.equal(attendance.records[0].status, 'late');
  await c('/classes/' + course.id + '/attendance', null, 403);
  const data = new FormData();
  data.set('file', new Blob(['%PDF-1.4\n%fixture\n%%EOF'], { type: 'application/pdf' }), 'Bài.pdf');
  const f = await a('/files', data);
  await a('/work/materials', { courseIds: [course.id], title: 'Tài liệu mẫu', fileIds: [f.id] });
  await c('/files/' + f.id, null, 403);
  assert((await b('/files/' + f.id)).length > 0);
  const dueAt = new Date(Date.now() + 3600000).toISOString();
  const hw = await a('/work/assignments', {
    courseId: course.id,
    title: 'Ôn tập',
    kind: 'text',
    dueAt,
  });
  const sub = await b('/work/assignments/' + hw.id + '/submit', { answer: '你好' });
  await a('/work/submissions/' + sub.id + '/grade', { score: 8, publish: true, comment: 'Tốt' });
  await a('/work/submissions/' + sub.id + '/redo', { dueAt, comment: 'Bổ sung Pinyin' });
  const repeated = await b('/work/assignments/' + hw.id + '/submit', { answer: '你好 nǐ hǎo' });
  assert.equal(repeated.attempt, 2);
  await a('/work/submissions/' + repeated.id + '/grade', { score: 8, publish: true, comment: 'Tốt' });
  const draft = await a('/exams/drafts', {
    title: 'Đề mẫu',
    questions: [
      { type: 'single', prompt: '你好', points: 1, options: ['A', 'B'], correct: ['A'] },
      { type: 'translate', prompt: '我爱你', points: 2 },
    ],
  });
  const [assign] = await a('/exams/drafts/' + draft.id + '/assign', {
    courseIds: [course.id],
    opensAt: new Date(Date.now() - 10000).toISOString(),
    closesAt: dueAt,
    confirmed: true,
    duration: 30,
    limit: 1,
    policy: 'best',
    category: 'Kiểm tra',
    revealAt: null,
  });
  const route = '/exams/assignments/' + assign.id;
  await c(route + '/start', {}, 403);
  const attempt = await b(route + '/start', {});
  assert(!JSON.stringify(attempt.questions).includes('"correct"'));
  const attemptPath = '/exams/attempts/' + attempt.id;
  await b(attemptPath, { answers: ['A', 'Tôi yêu bạn'], revision: 0 }, 200, 'PUT');
  await b(attemptPath + '/submit', {});
  await a(attemptPath + '/grade', { marks: [1, 2], comment: 'Giỏi' });
  const gradesPath = '/grades/' + course.id;
  assert.equal((await b(gradesPath)).grades.find((g) => g.source === 'exam').score, null);
  await a(route + '/publish', {});
  const grades = await b(gradesPath);
  assert.deepEqual(
    grades.grades.map((g) => g.score).sort((x, y) => x - y),
    [8, 10],
  );
  await c(gradesPath, null, 403);
  assert((await a(gradesPath + '/export')).length > 500);
  await a(gradesPath + '/weights', { weights: { 'Bài tập': 20, 'Kiểm tra': 90 } }, 400);
  await a(gradesPath + '/weights', { weights: { 'Bài tập': 20, 'Kiểm tra': 80 } });
  // Student files stay private even from an active classmate.
  await a('/classes/' + course.id + '/members', { userId: added.rows[0].id, status: 'active' });
  async function attachment(name, mime, content) {
    const form = new FormData();
    form.set('file', new Blob([content], { type: mime }), name);
    return (await b('/files', form)).id;
  }
  const pixel = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  );
  const photo1 = await attachment('一.png', 'image/png', pixel);
  const photo2 = await attachment('二.png', 'image/png', pixel);
  const wav = Buffer.alloc(1644);
  wav.write('RIFF');
  wav.writeUInt32LE(1636, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(1600, 40);
  const voice = await attachment('Đọc.wav', 'audio/wav', wav);
  for (const [kind, fileIds] of [
    ['photo', [photo2, photo1]],
    ['audio', [voice]],
  ]) {
    const task = await a('/work/assignments', {
      courseId: course.id,
      userIds: [student.id],
      title: kind,
      kind,
      dueAt,
    });
    const response = await b('/work/assignments/' + task.id + '/submit', { fileIds });
    assert.deepEqual(response.fileIds, fileIds);
    for (const id of fileIds) {
      await c('/files/' + id, null, 403);
      assert.deepEqual(await a('/files/' + id), await b('/files/' + id));
    }
  }
  await a('/classes/' + course.id + '/members', { userId: student.id, status: 'removed' });
  await b('/files/' + photo1, null, 403);
  await b('/files/' + voice, null, 403);
  await b('/files/' + f.id, null, 403);
  await a('/students/' + added.rows[0].id + '/access', { action: 'reset' });
  await c('/me', null, 401);
  await c('/auth/login', { login: row.username, password: 'NewPassword123' }, 401);
  console.log(
    'OK · sessions, roster, import, single use, file grants, homework, timed test, published grades, weights, Excel and revoked access',
  );
  await concurrentExam(a, client);
}

async function verifyClassSchedule(teacher, student, studentId) {
  const preview = '/classes/schedule-preview';
  const plan = {
    startAt: '2026-12-22T00:00:00+07:00',
    endAt: '2027-01-03T23:59:59.999+07:00',
    schedule: [
      { weekdays: [1, 3], startTime: '06:00', endTime: '07:30' },
      { weekdays: [0], startTime: '19:00', endTime: '20:30' },
    ],
  };
  const draft = { ...plan, name: 'HSK Sáng', place: 'Phòng 4' };
  const summary = await teacher(preview, plan);
  assert.equal(summary.count, 5);
  assert.deepEqual(summary.conflicts, []);
  assert.equal((await teacher('/classes')).length, 0);
  await student(preview, plan, 403);
  await student('/classes', draft, 403);
  const last = {
    ...plan,
    startAt: '2027-01-03T00:00:00+07:00',
    schedule: [{ weekdays: [0], startTime: '20:29', endTime: '21:30' }],
  };
  const other = await teacher('/classes', { ...last, name: 'Lớp tối' });
  const conflicts = (await teacher(preview, plan)).conflicts;
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].course.name, 'Lớp tối');
  assert.equal(conflicts[0].startAt, '2027-01-03T13:29:00.000Z');
  const blocked = await teacher('/classes', draft, 409);
  assert.match(blocked.message, /Lớp tối/);
  assert.equal((await teacher('/classes')).length, 1);
  const [clash] = await teacher('/classes/lessons');
  assert.equal(clash.courseId, other.id);
  await teacher('/classes/lessons/' + clash.id, { cancelled: true }, 200, 'PATCH');
  assert.deepEqual((await teacher(preview, plan)).conflicts, []);
  const results = await Promise.all(
    ['A', 'B'].map((name) => teacher('/classes', { ...draft, name }, [201, 409])),
  );
  assert.deepEqual(results.sort(), [201, 409]);
  const courses = await teacher('/classes');
  assert.equal(courses.length, 2);
  const created = courses.find((course) => course.id !== other.id);
  assert.equal(created._count.lessons, 5);
  assert.equal(courses.find((course) => course.id === other.id)._count.lessons, 0);
  await teacher('/classes/' + created.id + '/members', { userId: studentId, status: 'active' });
  const lessons = await student('/classes/lessons?courseId=' + created.id);
  assert.equal(lessons.length, 5);
  assert.equal(lessons[0].startAt, '2026-12-22T23:00:00.000Z');
  assert.equal(lessons[4].endAt, '2027-01-03T13:30:00.000Z');
  assert.ok(lessons.every((lesson) => lesson.place === draft.place));
  assert.equal((await student('/classes/' + created.id + '/attendance')).lessons.length, 5);
  assert.equal((await teacher(preview, plan)).conflicts.length, 5);
  await teacher('/classes/' + created.id, { archived: true }, 200, 'PATCH');
  assert.deepEqual((await teacher(preview, plan)).conflicts, []);
  console.log(
    'OK · class schedule preview, conflicts, atomic creation, concurrency and student calendar',
  );
}

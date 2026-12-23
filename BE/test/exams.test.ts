import assert from 'node:assert/strict';
import test from 'node:test';
import {
  autoMark,
  candidateQuestion,
  deadline,
  finalScore,
  gradeStatus,
  canReveal,
  parseQuestions,
  nextAttempt,
} from '../src/exams/rules';

test('separate marking tasks from fully scored attempts awaiting finalization', () => {
  assert.equal(gradeStatus('best', [null, 8], null), 'pending');
  assert.equal(gradeStatus('last', [null, 8], null), 'waiting');
  assert.equal(gradeStatus('best', [10], null), 'waiting');
  assert.equal(gradeStatus('best', [0], 0), 'graded');
});
const close = new Date('2026-12-23T20:00:00+07:00');
test('availability ends at the earlier limit, including the exact close instant', () => {
  assert.equal(deadline(new Date('2026-12-23T19:45:00+07:00'), 30, close).getTime(), close.getTime());
  assert.equal(
    deadline(new Date('2026-12-23T19:01:00+07:00'), 30, close).toISOString(),
    '2026-12-23T12:31:00.000Z',
  );
  assert.equal(nextAttempt({ opensAt: new Date(0), closesAt: close, limit: 2 }, [], close), null);
  assert.equal(
    nextAttempt({ opensAt: close, closesAt: new Date(+close + 1), limit: 2 }, [], new Date(+close - 1)),
    null,
  );
});
test('resume returns existing attempt without starting another or consuming an extra turn', () => {
  const rule = { opensAt: new Date(0), closesAt: close, limit: 1 };
  assert.equal(
    nextAttempt(rule, [{ state: 'active', id: 'old', deadline: close }], new Date(+close - 1)),
    'old',
  );
  assert.equal(
    nextAttempt(rule, [{ state: 'submitted', id: 'old', deadline: close }], new Date(+close - 1)),
    null,
  );
  assert.equal(nextAttempt(rule, [], new Date(+close - 1)), 1);
});
const base = {
  prompt: '你好',
  points: 2,
  type: 'multi',
  options: ['甲', '乙', '丙'],
  correct: ['甲', '丙'],
  explanation: 'secret',
};
test('multi-select is all-or-nothing, including duplicate inputs', () => {
  const [q] = parseQuestions([base]);
  assert.equal(autoMark(q, ['丙', '甲']), 2);
  assert.equal(autoMark(q, ['甲']), 0);
  assert.equal(autoMark(q, ['甲', '甲']), 0);
  assert.equal(autoMark(q, ['甲', '乙', '丙']), 0);
});
test('strict pinyin accepts equivalent Unicode, loose ignores tone but preserves ü', () => {
  const fill = { type: 'fill', prompt: '你好', correct: ['nǐ hǎo', 'nǐhǎo'], points: 1 };
  const [strict, loose, lu] = parseQuestions([
    fill,
    { ...fill, tones: false },
    { ...fill, tones: false, correct: ['lǜ'] },
  ]);
  assert.equal(autoMark(strict, ' NI\u030C   hǎo '), 1);
  assert.equal(autoMark(strict, 'nǐhǎo'), 1);
  assert.equal(autoMark(strict, 'ni hao'), 0);
  assert.equal(autoMark(strict, 'ni3 hao3'), 0);
  assert.equal(autoMark(loose, 'ni hao'), 1);
  assert.equal(autoMark(lu, 'lü'), 1);
  assert.equal(autoMark(lu, 'lu'), 0);
});
test('all teacher-approved sequences score and manual questions stay ungraded', () => {
  const [q, essay, translate] = parseQuestions([
    {
      type: 'order',
      prompt: '排序',
      options: ['我', '今天', '去'],
      correct: ['我 今天 去', '今天 我 去'],
      points: 3,
    },
    { type: 'essay', prompt: '写', points: 3 },
    { type: 'translate', prompt: '你好', points: 3 },
  ]);
  assert.equal(autoMark(q, ['今天', '我', '去']), 3);
  assert.equal(autoMark(q, ['我', '去', '今天']), 0);
  assert.equal(autoMark(essay, ''), null);
  assert.equal(autoMark(translate, 'xin chào'), null);
});
test('invalid answer keys are rejected before publishing', () => {
  assert.throws(() => parseQuestions([{ ...base, correct: ['missing'] }]));
  assert.throws(() => parseQuestions([{ ...base, type: 'order', correct: ['甲 乙'] }]));
  assert.throws(() => parseQuestions([{ ...base, points: 0 }]));
});
test('question projection hides answer, explanation and unknown fields; solutions wait for all classes', () => {
  const [q] = parseQuestions([{ ...base, private: 'leak' }]);
  const view = candidateQuestion(q);
  assert.equal(view.prompt, '你好');
  assert.equal('correct' in view || 'private' in view || 'explanation' in view, false);
  assert.equal(canReveal(true, close, new Date(+close + 1), close), false);
  assert.equal(canReveal(false, close, close, close), false);
  assert.equal(canReveal(true, null, close, close), false);
  assert.equal(canReveal(true, close, close, close), true);
});
test('grade finality respects remaining attempts and unresolved manual marks', () => {
  assert.equal(finalScore('best', [9], 2, false), null);
  assert.equal(finalScore('best', [0], 2, true), 0);
  assert.equal(finalScore('best', [9, null], 2, false), null);
  assert.equal(finalScore('last', [null, 4], 2, false), 4);
  assert.equal(finalScore('average', [0, 9], 2, false), 4.5);
  assert.equal(finalScore('average', [null, 9], 2, false), null);
  assert.equal(finalScore('best', [10, 9], 2, false), 10);
  assert.equal(finalScore('last', [], 2, true), null);
});
import { scale, markedQuestions, gradeStats } from '../src/exams/rules';
test('validation preserves teacher corrections only with an audit reason, and enforces question limits', () => {
  const questions = parseQuestions([base, { type: 'essay', prompt: 'Dịch', points: 3 }]);
  assert.equal(scale(questions, [0, null]), null);
  assert.equal(scale(questions, [0, 0]), 0);
  assert.equal(scale(questions, [2, 1.5]), 7);
  assert.doesNotThrow(() => markedQuestions(questions, [0, null], [0, 2], ''));
  assert.throws(() => markedQuestions(questions, [0, 1], [1, 2], ''));
  assert.throws(() => markedQuestions(questions, [0, 1], [1, 3.5], 'Lỗi nhập'));
  assert.throws(() => markedQuestions(questions, [0, 1], [1], 'Lỗi nhập'));
  assert.doesNotThrow(() => markedQuestions(questions, [0, 1], [1, 2], 'Chấp nhận đáp án khác'));
});
test('statistics use one result per pupil and skill, excluding ungraded work', () => {
  const questions = parseQuestions([
    { ...base, skill: 'Đọc' },
    { ...base, skill: 'Đọc', points: 1 },
  ]);
  const attempts = [
    { userId: 'a', score: 10, marks: [2, 1] },
    { userId: 'a', score: 0, marks: [0, 0] },
    { userId: 'b', score: 6.67, marks: [2, 0] },
    { userId: 'c', score: null, marks: [null, 0] },
  ];
  const best = gradeStats(questions, attempts, 'best');
  assert.equal(best.count, 2);
  assert.deepEqual(best.questions, [100, 50]);
  assert.deepEqual(best.skills, [{ skill: 'Đọc', rate: 75 }]);
  assert.deepEqual(gradeStats(questions, attempts, 'last').questions, [50, 0]);
  assert.deepEqual(gradeStats(questions, attempts, 'average').questions, [75, 25]);
});
test(
  'isolated PostgreSQL exam lifecycle',
  { skip: process.env.CHUNKAI_TEST_EXAMS !== '1' },
  async (t) => {
    await import('dotenv/config');
    const { readFile } = await import('node:fs/promises');
    const { randomUUID } = await import('node:crypto');
    const url = new URL(process.env.DATABASE_URL!);
    assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), 'Use a local test database');
    const schema = 'exams_test_' + process.pid + '_' + randomUUID().replaceAll('-', '');
    url.searchParams.set('schema', schema);
    process.env.DATABASE_URL = url.toString();
    const { db } = await import('../src/core');
    await db.$executeRawUnsafe('CREATE SCHEMA "' + schema + '"');
    t.after(async () => {
      try {
        await db.$executeRawUnsafe('DROP SCHEMA "' + schema + '" CASCADE');
      } finally {
        await db.$disconnect();
      }
    });
    assert.deepEqual(await db.$queryRawUnsafe('SELECT current_schema() AS name'), [{ name: schema }]);
    const migration = await readFile('prisma/migrations/202612230001_init/migration.sql', 'utf8');
    for (const sql of migration
      .replace(/--[^\n]*/g, '')
      .split(';')
      .map((s) => s.trim())) {
      if (!sql || sql.startsWith('CREATE SCHEMA')) continue;
      assert.match(sql, /^(CREATE (UNIQUE )?(TABLE|INDEX)|ALTER TABLE) "/);
      assert.ok(!sql.includes('"public".'));
      await db.$executeRawUnsafe(sql);
    }
    const { ExamsController, canReadExamFile } = await import('../src/exams');
    const exam = new ExamsController();
    const person = async (username: string, role: 'teacher' | 'student' = 'student') => {
      const u = await db.user.create({ data: { username, name: username, role } });
      return { user: { ...u, role } };
    };
    const owner = await person('teacher', 'teacher');
    const amy = await person('amy');
    const binh = await person('binh');
    const cuong = await person('cuong');
    const createCourse = async (code: string) =>
      db.course.create({
        data: {
          name: code,
          code,
          members: {
            create: [
              { userId: amy.user.id, status: 'active' },
              { userId: binh.user.id, status: 'active' },
              { userId: cuong.user.id, status: 'pending' },
            ],
          },
        },
      });
    const a = await createCourse('A');
    const b = await createCourse('B');
    const audio = await db.upload.create({
      data: { name: 'a.mp3', mime: 'audio/mpeg', ownerId: owner.user.id, size: 1000 },
    });
    const key = {
      type: 'listen',
      prompt: '听',
      points: 1,
      options: ['你', '他'],
      correct: ['你'],
      audioId: audio.id,
    };
    const bank = await exam.saveQuestion(owner, { content: key });
    const draft = await exam.saveDraft(owner, { title: '听力', questions: [bank.content] });
    const timing = {
      opensAt: new Date(Date.now() - 60000).toISOString(),
      closesAt: new Date(Date.now() + 1200000).toISOString(),
    };
    const [first] = await exam.assign(owner, draft.id, { ...timing, courseIds: [a.id] });
    const delayed = {
      ...timing,
      courseIds: [b.id],
      opensAt: new Date(Date.now() + 600000).toISOString(),
    };
    await assert.rejects(() => exam.assign(owner, draft.id, delayed), /Trùng học sinh/);
    const [second] = await exam.assign(owner, draft.id, { ...delayed, confirmed: true });
    await t.test(
      'roster, schedule, exemption and attachment checks run before content release',
      async () => {
        await assert.rejects(() => exam.start(cuong, first.id, {}));
        await assert.rejects(() => exam.start(amy, second.id, {}));
        await assert.rejects(() => exam.detail(amy, first.id));
        assert.equal(await canReadExamFile(amy.user, audio.id), false);
        await exam.roster(owner, first.id, { userId: binh.user.id, exempt: true });
        await assert.rejects(() => exam.start(binh, first.id, {}));
        await exam.roster(owner, first.id, { userId: binh.user.id, exempt: false });
        await db.member.updateMany({
          where: { courseId: a.id, userId: cuong.user.id },
          data: { status: 'active' },
        });
        await assert.rejects(() => exam.start(cuong, first.id, {}));
        await exam.roster(owner, first.id, { userId: cuong.user.id, exempt: false });
        const session = await exam.start(cuong, first.id, {});
        await exam.save(cuong, session.id, { answers: ['他'], revision: 0 });
        await db.member.updateMany({
          where: { courseId: a.id, userId: cuong.user.id },
          data: { status: 'removed' },
        });
        assert.equal(await canReadExamFile(cuong.user, audio.id), false);
        await assert.rejects(() => exam.submit(cuong, session.id, {}));
        await db.examAttempt.update({ where: { id: session.id }, data: { deadline: new Date(0) } });
        await exam.list(owner);
        assert.equal(
          (await db.examAttempt.findUniqueOrThrow({ where: { id: session.id } })).state,
          'withdrawn',
        );
      },
    );
    await t.test('concurrent starts resume; old drafts and answer keys stay immutable', async () => {
      await exam.saveQuestion(owner, { id: bank.id, content: { ...key, correct: ['他'] } });
      await exam.saveDraft(owner, {
        id: draft.id,
        title: 'Edited',
        questions: [{ ...key, prompt: 'Edited', correct: ['他'] }],
      });
      const sessions = await Promise.all(Array.from({ length: 4 }, () => exam.start(amy, first.id, {})));
      assert.equal(new Set(sessions.map((s) => s.id)).size, 1);
      const s = sessions[0];
      assert.equal(s.questions[0].prompt, '听');
      assert.equal('correct' in s.questions[0], false);
      assert.equal(await canReadExamFile(amy.user, audio.id), true);
      await exam.save(amy, s.id, { revision: 0, answers: ['你'] });
      await assert.rejects(() => exam.save(binh, s.id, { revision: 1, answers: ['他'] }));
      await assert.rejects(() => exam.save(amy, s.id, { revision: 0, answers: ['他'] }));
      const resumed = await exam.start(amy, first.id, {});
      assert.deepEqual(resumed.answers, ['你']);
      assert.deepEqual(resumed.deadline, s.deadline);
      await Promise.all([exam.submit(amy, s.id, {}), exam.submit(amy, s.id, {})]);
      assert.equal(await canReadExamFile(amy.user, audio.id), false);
      const stored = await db.grade.findMany({ where: { sourceId: first.id, userId: amy.user.id } });
      assert.equal(stored.length, 1);
      assert.equal(stored[0].score, 10);
      const privateList = await exam.list(amy);
      assert.ok(!JSON.stringify(privateList).includes('"score":10'));
      await exam.publish(owner, first.id, {});
      const published = await exam.list(amy);
      assert.match(JSON.stringify(published), /"score":10/);
      await assert.rejects(() => exam.detail(amy, first.id));
    });
    await t.test(
      'late writes are ignored, old answers auto-submitted, shared solution waits for last class',
      async () => {
        const s = await exam.start(binh, first.id, {});
        await exam.save(binh, s.id, { revision: 0, answers: ['他'] });
        await db.examAttempt.update({ where: { id: s.id }, data: { deadline: new Date(0) } });
        await exam.submit(binh, s.id, { revision: 1, answers: ['你'] });
        const row = await db.examAttempt.findUniqueOrThrow({ where: { id: s.id } });
        assert.equal(row.score, 0);
        assert.deepEqual(row.answers, ['他']);
        await db.examAssignment.update({
          where: { id: first.id },
          data: { closesAt: new Date(0), revealAt: new Date(0) },
        });
        await assert.rejects(() => exam.detail(amy, first.id));
        await db.examAssignment.update({ where: { id: second.id }, data: { closesAt: new Date(0) } });
        const report = await exam.detail(amy, first.id);
        assert.equal(report.attempts?.length, 1);
        assert.deepEqual(report.attempts?.[0].answers, ['你']);
        await assert.rejects(() => exam.detail(binh, first.id));
        assert.equal(await canReadExamFile(amy.user, audio.id), true);
      },
    );
    await t.test(
      'manual marking, multiple attempts, grade closure, update history and republication',
      async () => {
        const d = await exam.saveDraft(owner, {
          title: 'Dịch',
          questions: [{ type: 'translate', points: 2, prompt: '你好' }],
        });
        const [assignment] = await exam.assign(owner, d.id, {
          ...timing,
          courseIds: [a.id],
          limit: 2,
          policy: 'average',
        });
        const one = await exam.start(amy, assignment.id, { number: 1 });
        await exam.submit(amy, one.id, { revision: 0, answers: ['你好'] });
        await exam.grade(owner, one.id, { marks: [1], comment: 'Lần 1' });
        await assert.rejects(() => exam.publish(owner, assignment.id, {}));
        await assert.rejects(() => exam.start(amy, assignment.id, { number: 1 }));
        const two = await exam.start(amy, assignment.id, { number: 2 });
        await exam.submit(amy, two.id, { revision: 0, answers: ['Xin chào'] });
        await assert.rejects(() => exam.publish(owner, assignment.id, {}));
        await exam.grade(owner, two.id, { marks: [2], comment: 'Lần 2' });
        await exam.publish(owner, assignment.id, {});
        const query = { sourceId: assignment.id, userId: amy.user.id };
        assert.equal((await db.grade.findFirstOrThrow({ where: query })).score, 7.5);
        await assert.rejects(() => exam.grade(owner, one.id, { marks: [0] }));
        await exam.grade(owner, one.id, { marks: [0], reason: 'Sai ngôn ngữ' });
        const adjusted = await db.grade.findFirstOrThrow({ where: query });
        assert.equal(adjusted.status, 'graded');
        assert.equal(adjusted.score, 5);
        assert.equal(await db.examMarkChange.count({ where: { attemptId: one.id } }), 2);
      },
    );
  },
);

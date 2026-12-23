import assert from 'node:assert/strict';
import test from 'node:test';
import * as work from '../src/work/rules.ts';
import * as input from '../src/work/input.ts';

const dueAt = new Date('2026-12-24T17:00:00Z');
const late = new Date('2026-12-24T17:00:01Z');
const deadline = { dueAt, allowLate: false };
const student = { id: 'A', courseIds: ['active'] };

test('A material is readable only through a visible share in an active class', () => {
  assert.equal(work.materialAccess(student, { courseIds: ['removed', 'active'], hidden: false }), true);
  assert.equal(work.materialAccess(student, { courseIds: ['active'], hidden: true }), false);
  assert.equal(
    work.materialAccess(student, { courseIds: ['pending', 'removed'], hidden: false }),
    false,
  );
});

test('Only assigned active students can read attachments, and only their own submitted files', () => {
  const task = { courseId: 'active', userIds: ['A', 'B'] };
  assert.equal(work.taskAccess(student, task), true);
  assert.equal(work.taskAccess(student, { ...task, userIds: ['B'] }), false);
  assert.equal(work.taskAccess(student, task, 'A'), true);
  assert.equal(work.taskAccess(student, task, 'B'), false);
  assert.equal(work.taskAccess(student, { ...task, courseId: 'removed' }, 'A'), false);
});

test('The deadline is inclusive and server time determines whether to mark or reject late work', () => {
  assert.deepEqual(work.submissionWindow(deadline, null, dueAt), { attempt: 1, late: false });
  assert.throws(() => work.submissionWindow(deadline, null, late), /hạn/);
  assert.deepEqual(work.submissionWindow({ ...deadline, allowLate: true }, null, late), {
    attempt: 1,
    late: true,
  });
});

test('Only an explicit redo unlocks another attempt, using the replacement deadline', () => {
  const latest = { attempt: 1, redoDueAt: null };
  assert.throws(() => work.submissionWindow(deadline, latest, dueAt), /nộp/);
  const redo = { ...latest, redoDueAt: new Date('2026-12-25T00:00:00Z') };
  assert.deepEqual(work.submissionWindow(deadline, redo, late), { attempt: 2, late: false });
  assert.throws(() => work.submissionWindow(deadline, redo, new Date('2026-12-26')), /hạn/);
});

test('Required response types cannot be bypassed by empty answers or unrelated files', () => {
  assert.throws(() => work.checkAnswer('text', '   ', []));
  assert.throws(() => work.checkAnswer('file', 'x', []));
  assert.throws(() => work.checkAnswer('photo', 'x', ['image/png', 'application/pdf']));
  assert.throws(() => work.checkAnswer('audio', 'x', ['audio/mp4', 'audio/wav']));
  work.checkAnswer('audio', '', ['audio/webm']);
  work.checkAnswer('photo', '', ['image/png', 'image/jpeg']);
  work.checkAnswer('text', '你好', []);
});

test('Draft marks and feedback stay private, but published zero and redo instructions are visible', () => {
  const draft = { score: 0, comment: 'nǐ hǎo', published: false, redoNote: 'Đọc lại', redoDueAt: dueAt };
  const result = work.studentView(draft);
  assert.equal(result.score, null);
  assert.equal(result.comment, '');
  assert.equal(result.redoNote, 'Đọc lại');
  const visible = work.studentView({ ...draft, published: true });
  assert.equal(visible.score, 0);
  assert.equal(visible.comment, 'nǐ hǎo');
});

test('A material needs a file or an HTTP(S) URL, and retains folder and lesson labels', () => {
  const base = { title: 'Chào hỏi', folder: 'HSK 1', lesson: '第一课', courseIds: ['c1', 'c2'] };
  assert.equal(input.material.safeParse(base).success, false);
  assert.equal(input.material.safeParse({ ...base, link: 'javascript:alert(1)' }).success, false);
  assert.equal(input.material.safeParse({ ...base, link: 'https://example.com/audio' }).success, true);
  assert.equal(input.material.parse({ ...base, fileIds: ['f'] }).lesson, '第一课');
  assert.equal(input.material.parse({ ...base, fileIds: ['f'] }).folder, 'HSK 1');
});

test('Assignment parsing preserves Vietnam deadlines and rejects duplicate files or empty individual lists', () => {
  const task = { title: 'Tập viết', kind: 'photo', courseId: 'c', dueAt: '2026-12-25T00:00:00+07:00' };
  assert.equal(input.assignment.parse(task).dueAt.toISOString(), '2026-12-24T17:00:00.000Z');
  assert.equal(input.assignment.safeParse({ ...task, userIds: [] }).success, false);
  assert.equal(input.response.safeParse({ fileIds: ['x', 'x'] }).success, false);
  assert.deepEqual(input.response.parse({ fileIds: ['b', 'a'] }).fileIds, ['b', 'a']);
});

test('A revised score needs a reason, and no score may leave the 0 to 10 scale', () => {
  assert.equal(input.evaluation.safeParse({ score: 11 }).success, false);
  assert.equal(input.evaluation.safeParse({ score: -1 }).success, false);
  assert.doesNotThrow(() => work.checkRevision(null, 0, ''));
  assert.throws(() => work.checkRevision(0, 2, '  '));
  assert.doesNotThrow(() => work.checkRevision(0, 2, 'Xem lại trang 2'));
});

test('All attempts update the same grade identity and a redo clears the previous score', () => {
  const task = { id: 'assignment', courseId: 'c', title: 'Nói', category: 'Bài tập', dueAt };
  const result = work.gradeEntry(task, 'A', 'published', dueAt, 9, 'Tốt');
  assert.equal(result.sourceId, 'assignment');
  assert.equal(result.score, 9);
  const redo = work.gradeEntry(task, 'A', 'assigned', late);
  assert.deepEqual(redo, {
    source: 'work',
    sourceId: 'assignment',
    userId: 'A',
    courseId: 'c',
    title: 'Nói',
    category: 'Bài tập',
    dueAt: late,
    score: null,
    comment: '',
    status: 'assigned',
  });
});

test('Review queue counts drafts separately and skips assignments awaiting a new attempt', () => {
  const item = { sourceId: 'a', courseId: 'class', title: 'Nói' };
  const entries = ['pending', 'graded', 'pending', 'assigned', 'published'].map((status) => ({
    ...item,
    status,
  }));
  assert.deepEqual(work.reviewQueue(entries), [{ ...item, pending: 2, graded: 1 }]);
});

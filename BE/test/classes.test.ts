import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ForbiddenException } from '@nestjs/common';
import { ClassesController } from '../src/classes';
import { courseInput, coursePatch, lessonInput, recordInput, parseInput } from '../src/classes/inputs';
import {
  dateRange,
  joinStatus,
  overlaps,
  planCourse,
  planWeekly,
  revise,
  summarize,
  validRoster,
} from '../src/classes/rules';

test('yêu cầu chờ duyệt không tự chuyển thành thành viên khi gửi lại', () => {
  assert.equal(joinStatus(true), 'pending');
  assert.equal(joinStatus(false), 'active');
  assert.equal(joinStatus(false, 'pending'), 'pending');
  assert.equal(joinStatus(true, 'active'), 'active');
});

test('học sinh bị xóa hoặc bị từ chối cần duyệt lại ngay cả ở lớp tự vào', () => {
  assert.equal(joinStatus(false, 'removed'), 'pending');
  assert.equal(joinStatus(false, 'denied'), 'pending');
});

test('một ngày Việt Nam bắt đầu từ 17 giờ UTC hôm trước, không tràn sang ngày kế tiếp', () => {
  const range = dateRange('2026-12-21', '2026-12-21');
  assert.equal(range.gte.toISOString(), '2026-12-20T17:00:00.000Z');
  assert.equal(range.lt.toISOString(), '2026-12-21T17:00:00.000Z');
  assert.throws(() => dateRange('2026-02-29', '2026-03-01'));
  assert.throws(() => dateRange('2026-12-22', '2026-12-21'));
});

const first = {
  startAt: new Date('2026-12-21T06:00:00+07:00'),
  endAt: new Date('2026-12-21T07:30:00+07:00'),
};

test('lặp thứ hai và thứ tư tới đúng ngày kết thúc theo giờ Việt Nam', () => {
  const days = planWeekly(first, '2026-12-28', [1, 3]);
  assert.deepEqual(
    days.map((row) => row.endAt.toISOString()),
    ['2026-12-21T00:30:00.000Z', '2026-12-23T00:30:00.000Z', '2026-12-28T00:30:00.000Z'],
  );
  assert.throws(() => planWeekly(first, '2026-12-20'));
  assert.throws(() => planWeekly({ ...first, endAt: first.startAt }));
});

const morning = { weekdays: [1, 3], startTime: '06:00', endTime: '07:30' };
const sunday = { weekdays: [0], startTime: '19:00', endTime: '20:30' };
const courseDates = {
  startAt: new Date('2026-12-22T00:00:00+07:00'),
  endAt: new Date('2027-01-03T23:59:59.999+07:00'),
};

test('tạo lớp dùng nhiều khung giờ, bỏ qua ngày đầu không học, gồm cả Chủ nhật cuối khóa', () => {
  const rows = planCourse(courseDates, [sunday, morning]);
  assert.deepEqual(
    rows.map((row) => row.startAt.toISOString()),
    [
      '2026-12-22T23:00:00.000Z',
      '2026-12-27T12:00:00.000Z',
      '2026-12-27T23:00:00.000Z',
      '2026-12-29T23:00:00.000Z',
      '2027-01-03T12:00:00.000Z',
    ],
  );
  assert.equal(rows[4].endAt.toISOString(), '2027-01-03T13:30:00.000Z');
  assert.ok(rows[0].seriesId);
  assert.equal(rows[0].seriesId, rows[3].seriesId);
  assert.notEqual(rows[0].seriesId, rows[1].seriesId);
});

test('hai khung cùng ngày có thể nối tiếp nhưng không được chồng giờ', () => {
  const next = { weekdays: [3], startTime: '07:30', endTime: '09:00' };
  assert.equal(planCourse(courseDates, [next, morning]).length, 5);
  assert.throws(() => planCourse(courseDates, [next, { ...morning, endTime: '07:31' }]), /trùng/i);
});

test('lịch lớp cần đủ ngày, khoảng giờ hợp lệ và có buổi trong thời gian học', () => {
  assert.throws(() => planCourse({ startAt: courseDates.startAt }, [morning]), /ngày/i);
  assert.throws(() => planCourse({ endAt: courseDates.endAt }, [morning]), /ngày/i);
  assert.throws(() => planCourse(courseDates, [{ ...sunday, endTime: '19:00' }]), /giờ/i);
  assert.throws(() => planCourse(courseDates, [{ ...sunday, endTime: '01:00' }]), /giờ/i);
  assert.throws(() => planCourse({ ...courseDates, endAt: courseDates.startAt }, [sunday]), /buổi/i);
  assert.throws(
    () => planCourse({ ...courseDates, endAt: new Date('2030-01-01') }, [morning]),
    /2 năm/,
  );
});

test('chỉ nhận thứ và giờ hợp lệ khi tạo lớp, không chèn lại lịch khi sửa thông tin', () => {
  const input = { name: 'HSK 1', schedule: [morning] };
  assert.deepEqual(parseInput(courseInput, input).schedule, [morning]);
  assert.throws(() => parseInput(coursePatch, input));
  assert.throws(() => parseInput(courseInput, { ...input, schedule: [] }));
  for (const change of [
    { weekdays: [] },
    { weekdays: [7] },
    { startTime: '24:00' },
    { endTime: '8:00' },
  ]) {
    assert.throws(() => parseInput(courseInput, { ...input, schedule: [{ ...morning, ...change }] }));
  }
});

const group = [
  { id: '1', ...first, seriesId: 'A', cancelled: false },
  {
    id: '2',
    startAt: new Date('2026-12-27T23:00Z'),
    endAt: new Date('2026-12-28T00:30Z'),
    seriesId: 'A',
    cancelled: false,
  },
  {
    id: '3',
    startAt: new Date('2027-01-03T23:00Z'),
    endAt: new Date('2027-01-04T00:30Z'),
    seriesId: 'A',
    cancelled: true,
  },
];
const moved = { startAt: new Date('2026-12-28T23:00Z'), endAt: new Date('2026-12-29T01:00Z') };

test('dời một buổi không sửa những tuần sau', () => {
  const changed = revise(group, group[1], moved, 'one');
  assert.deepEqual(
    changed.map((row) => row.id),
    ['2'],
  );
  assert.equal(changed[0].startAt.toISOString(), '2026-12-28T23:00:00.000Z');
});

test('dời các buổi sau đúng độ lệch và thời lượng, giữ trạng thái nghỉ', () => {
  const changed = revise(group, group[1], moved, 'future');
  assert.deepEqual(
    changed.map((row) => row.id),
    ['2', '3'],
  );
  assert.equal(changed[1].endAt.toISOString(), '2027-01-05T01:00:00.000Z');
  assert.equal(changed[1].cancelled, true);
});

test('cảnh báo trùng giờ trừ buổi nghỉ và hai buổi nối tiếp', () => {
  assert.equal(overlaps(first, { ...first, cancelled: true }), false);
  assert.equal(overlaps(first, { startAt: first.endAt, endAt: moved.endAt }), false);
  assert.equal(overlaps(first, { ...first, endAt: new Date('2026-12-21T00:00Z') }), true);
});

test('buổi bù có điểm danh riêng, loại buổi nghỉ và tách từng học sinh', () => {
  const lessons = [...group, { id: '4', cancelled: false }];
  const records = [
    { userId: 'an', lessonId: '3', status: 'absent' },
    { userId: 'an', lessonId: '4', status: 'late' },
    { userId: 'bien', lessonId: '4', status: 'excused' },
    { userId: 'an', lessonId: '1', status: 'present' },
  ];
  assert.deepEqual(summarize(['an'], lessons, records), [
    { userId: 'an', present: 1, late: 1, excused: 0, absent: 0, unmarked: 1 },
  ]);
});

test('chỉ ghi nhận thành viên trong lớp, mỗi học sinh tối đa một dòng', () => {
  assert.equal(validRoster(['an', 'bien'], ['an']), true);
  assert.equal(validRoster(['an', 'bien'], ['an', 'an']), false);
  assert.equal(validRoster(['an', 'bien'], ['son']), false);
});

test('lớp học giữ chữ Hán và Pinyin, không nhận mã mời từ phía nhập liệu', () => {
  assert.deepEqual(parseInput(courseInput, { name: '  早上好 · zǎo shang hǎo  ' }), {
    name: '早上好 · zǎo shang hǎo',
  });
  assert.throws(() => parseInput(courseInput, { name: 'A', code: 'HEHEHE' }));
});

test('từ chối giờ không có múi giờ, giữ nguyên giờ Việt Nam hợp lệ', () => {
  const payload = {
    title: 'Bài 1',
    startAt: '2026-12-21T19:00:00+07:00',
    endAt: '2026-12-21T20:00:00+07:00',
  };
  assert.equal(parseInput(lessonInput, payload).startAt.toISOString(), '2026-12-21T12:00:00.000Z');
  assert.throws(() => parseInput(lessonInput, { ...payload, startAt: '2026-12-21T19:00' }));
});

test('chưa điểm danh có thể đặt lại rõ ràng, cấm nhập tùy ý trạng thái', () => {
  const cleared = { records: [{ userId: 'an', status: null }] };
  assert.equal(parseInput(recordInput, cleared).records[0].status, null);
  assert.throws(() => parseInput(recordInput, { records: [{ userId: 'an', status: 'okay' }] }));
});

test('học sinh không tự duyệt, đọc danh sách, cấp mã, sửa lịch hoặc điểm danh', async () => {
  const controller = new ClassesController();
  const student = {
    user: { id: 'an', name: 'An', role: 'student' as const, username: 'an', email: null },
  };
  await assert.rejects(
    controller.setMember(student, 'HSK', { userId: 'an', status: 'active' }),
    ForbiddenException,
  );
  await assert.rejects(controller.roster(student, 'HSK'), ForbiddenException);
  await assert.rejects(controller.rotate(student, 'HSK'), ForbiddenException);
  await assert.rejects(
    controller.patchLesson(student, 'buoi', { cancelled: true }),
    ForbiddenException,
  );
  await assert.rejects(
    controller.mark(student, 'buoi', { records: [{ userId: 'an', status: 'present' }] }),
    ForbiddenException,
  );
});

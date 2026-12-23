import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calendarPeriod,
  navigate,
  defaultLesson,
  shiftEnd,
  courseTiming,
  scheduleIssue,
  scheduleDay,
} from '../src/classes/dates';

test('liên kết lịch mở đúng tuần học và bỏ qua ngày không hợp lệ', () => {
  const today = '2026-12-23';
  assert.equal(scheduleDay('2027-01-03', today), '2027-01-03');
  for (const day of [undefined, '', 'khong-hop-le', '2026-02-29', '0000-01-01']) {
    assert.equal(scheduleDay(day, today), today);
  }
});

const slot = { weekdays: [1, 3], startTime: '19:00', endTime: '20:30' };
test('lịch tạo lớp gửi cả ngày đầu và ngày cuối theo giờ Việt Nam', () => {
  const timing = courseTiming('2026-12-21', '2027-01-01', [slot]);
  assert.deepEqual(timing, {
    startAt: '2026-12-21T00:00:00+07:00',
    endAt: '2027-01-01T23:59:59.999+07:00',
    schedule: [slot],
  });
  assert.equal(scheduleIssue(timing), '');
});
test('có thể tạo lớp xếp lịch sau, không gửi chuỗi buổi học rỗng', () => {
  const timing = courseTiming('', '');
  assert.deepEqual(timing, { startAt: null, endAt: null });
  assert.equal(scheduleIssue(timing), '');
});
test('thiếu ngày, chưa chọn thứ hoặc sai giờ ở khung thứ hai đều phải sửa trước khi xem lịch', () => {
  assert.match(scheduleIssue(courseTiming('2026-12-21', '', [slot])), /ngày/);
  assert.match(scheduleIssue(courseTiming('2026-12-22', '2026-12-21', [slot])), /ngày/);
  const check = (change: Partial<typeof slot>) =>
    scheduleIssue(courseTiming('2026-12-21', '2026-12-24', [slot, { ...slot, ...change }]));
  assert.match(check({ weekdays: [] }), /thứ/);
  assert.match(check({ startTime: '' }), /giờ/);
  assert.match(check({ endTime: '19:00' }), /giờ/);
  assert.match(check({ endTime: '18:00' }), /giờ/);
});

test('tuần bắt đầu thứ Hai và kết thúc Chủ nhật qua giao thừa', () => {
  assert.deepEqual(calendarPeriod('2027-01-03', 'week'), { from: '2026-12-28', to: '2027-01-03' });
});
test('tháng Hai năm nhuận không bị tràn sang tháng Ba', () => {
  assert.deepEqual(calendarPeriod('2028-02-21', 'month'), { from: '2028-02-01', to: '2028-02-29' });
  assert.equal(navigate('2028-01-31', 1, 'month'), '2028-02-29');
  assert.equal(navigate('2028-01-01', -1, 'day'), '2027-12-31');
});
test('đổi ngày giờ giữ đúng thời lượng qua nửa đêm', () => {
  assert.equal(
    shiftEnd('2026-12-21T19:00', '2026-12-21T20:30', '2027-01-01T23:15'),
    '2027-01-02T00:45',
  );
});
test('đúng buổi đã chọn từ trang tổng quan được ưu tiên, mặc định chọn buổi đang học', () => {
  const rows = [
    { id: 'A', startAt: '2026-12-21T08:00:00+07:00', endAt: '2026-12-21T09:30:00+07:00' },
    { id: 'B', startAt: '2026-12-21T10:00:00+07:00', endAt: '2026-12-21T11:00:00+07:00' },
  ];
  assert.equal(defaultLesson(rows, 'A', Date.parse('2026-12-21T10:30:00+07:00')), 'A');
  assert.equal(defaultLesson(rows, '', Date.parse('2026-12-21T10:30:00+07:00')), 'B');
  assert.equal(defaultLesson(rows, 'A', Date.parse('2026-12-21T08:30:00+07:00')), 'A');
  assert.equal(defaultLesson([], '', Date.now()), '');
});

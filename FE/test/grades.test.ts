import assert from 'node:assert/strict';
import test from 'node:test';
import { average } from '../src/average';
const weights = { 'Bài tập': 20, 'Giữa kỳ': 30, 'Cuối kỳ': 50 };
const marks = [
  { category: 'Bài tập', score: 8 },
  { category: 'Giữa kỳ', score: 7 },
];
test('renormalize incomplete weights', () =>
  assert.deepEqual(average(marks, weights), { score: 7.4, final: false }));
test('all groups scored', () =>
  assert.deepEqual(average([...marks, { category: 'Cuối kỳ', score: 9 }], weights), {
    score: 8.2,
    final: true,
  }));
test('score zero does not mean missing', () =>
  assert.deepEqual(
    average(
      [
        { category: 'Bài tập', score: 0 },
        { category: 'Giữa kỳ', score: null },
      ],
      weights,
    ),
    { score: 0, final: false },
  ));
test('ungraded is not zero', () =>
  assert.deepEqual(average([], weights), { score: null, final: false }));

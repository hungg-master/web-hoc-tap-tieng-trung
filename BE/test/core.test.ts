import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  localLogin,
  hashPassword,
  matchesPassword,
  matchesToken,
  canViewFile,
  identify,
} from '../src/rules';

test('reject locked accounts even for valid credentials', async () => {
  const hash = await hashPassword('Khau-Thi-212!');
  assert.equal(await matchesPassword('Khau-Thi-212!', hash), true);
  assert.equal(await matchesPassword('false', hash), false);
  assert.equal(await localLogin('Khau-Thi-212!', { hash, locked: true }), false);
});
test('expired or consumed token is unusable', () => {
  assert.equal(matchesToken(null, new Date(5000), 'ABC', 1000), false);
  assert.equal(matchesToken('ABC', new Date(1000), 'ABC', 1000), false);
  assert.equal(matchesToken('ABC', new Date(2000), 'ABC', 1000), true);
});
test('require current grants for student files', () => {
  assert.equal(canViewFile('student', false, false), false);
  assert.equal(canViewFile('student', true, false), true);
  assert.equal(canViewFile('student', false, true), true);
});
test('prevent joining two students by matching name, reject conflicting ids', () => {
  assert.deepEqual(
    identify({ username: 'chi1', email: 'c@x.vn' }, [
      { id: 'a', username: 'chi1', email: null },
      { id: 'b', username: 'chi2', email: 'c@x.vn' },
    ]),
    { type: 'conflict' },
  );
  assert.deepEqual(identify({ username: 'chi1' }, [{ id: 'a', username: 'chi1', email: null }]), {
    type: 'existing',
    id: 'a',
  });
  assert.deepEqual(identify({ username: 'chi3' }, [{ id: 'a', username: 'chi1', email: null }]), {
    type: 'new',
  });
});

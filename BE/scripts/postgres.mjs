import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
const dir = resolve('local/pg'),
  bin = resolve('node_modules/@embedded-postgres/windows-x64/native/bin');
if (!existsSync(bin + '/pg_ctl.exe'))
  throw Error('Cần PostgreSQL trên Windows x64, hoặc dùng DATABASE_URL và máy chủ PostgreSQL riêng.');
function run(command, args, check = true) {
  const r = spawnSync(bin + '/' + command + '.exe', args, {
    windowsHide: true,
    stdio: check ? 'inherit' : 'ignore',
  });
  if (check && r.status !== 0) throw r.error || Error(command + ' thất bại: ' + r.status);
  return r.status === 0;
}
const ctl = ['-D', dir];
if (process.argv[2] === 'stop') {
  run('pg_ctl', [...ctl, 'stop', '-m', 'fast', '-w']);
  process.exit(0);
}
mkdirSync('local', { recursive: true });
if (!existsSync('.env')) {
  if (existsSync(dir + '/PG_VERSION')) throw Error('Cần phục hồi .env trước khi chạy lại.');
  writeFileSync(
    '.env',
    'DATABASE_URL=postgresql://chunkai:' +
      randomBytes(24).toString('hex') +
      '@127.0.0.1:55438/postgres?schema=public\nWEB_ORIGIN=http://localhost:3000,http://127.0.0.1:3000\nPORT=4000\nLOCAL_DEMO=true\n',
    { flag: 'wx' },
  );
}
const url = new URL(readFileSync('.env', 'utf8').match(/^DATABASE_URL=["']?([^"'\s]+)/m)[1]);
if (url.hostname !== '127.0.0.1' || url.username !== 'chunkai' || url.port !== '55438')
  throw Error('Đã cấu hình cơ sở dữ liệu riêng. Bỏ qua db:local.');
if (!existsSync(dir + '/PG_VERSION')) {
  const pwFile = resolve('local/pass-' + randomBytes(8).toString('hex'));
  writeFileSync(pwFile, url.password + '\n', { flag: 'wx', mode: 0o600 });
  try {
    run('initdb', [
      '-D',
      dir,
      '-U',
      'chunkai',
      '--auth=scram-sha-256',
      '--encoding=UTF8',
      '--locale=C',
      '--pwfile=' + pwFile,
    ]);
  } finally {
    unlinkSync(pwFile);
  }
}
if (!run('pg_ctl', [...ctl, 'status'], false))
  run('pg_ctl', [
    ...ctl,
    '-l',
    resolve('local/postgres.log'),
    '-o',
    '-h 127.0.0.1 -p 55438',
    '-w',
    'start',
  ]);
console.log('PostgreSQL · 127.0.0.1:55438');

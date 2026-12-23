import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readdir, unlink, rmdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { verify } from './check.mjs';

const url = new URL(process.env.DATABASE_URL);
if (
  url.hostname !== '127.0.0.1' ||
  process.env.NODE_ENV === 'production' ||
  process.env.LOCAL_DEMO !== 'true'
) {
  throw Error('Chỉ chạy test:http với PostgreSQL cục bộ của bản demo.');
}
const schema = 'ck_http_' + randomUUID().replaceAll('-', '');
url.searchParams.set('schema', schema);
const dir = await mkdtemp(resolve(tmpdir(), 'ck-qa-'));
const env = {
  ...process.env,
  DATABASE_URL: url.href,
  PORT: '4011',
  HOST: '127.0.0.1',
  NODE_ENV: 'test',
  UPLOAD_DIR: dir,
  SMTP_HOST: '',
  S3_BUCKET: '',
  TRUST_PROXY_HOPS: '',
};
const db = new PrismaClient({ datasourceUrl: url.href });
let server;
try {
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
    env,
    stdio: 'inherit',
    windowsHide: true,
  });
  const [current] = await db.$queryRawUnsafe('SELECT current_schema() AS name');
  if (current.name !== schema) throw Error('Sai schema');
  const password = randomUUID();
  const origin = 'https://chunkai.example';
  const production = { ...env, NODE_ENV: 'production', WEB_ORIGIN: origin };
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/owner.ts'], {
    env: { ...production, OWNER_NAME: 'Kiểm thử', OWNER_USERNAME: 'giaovien', OWNER_PASSWORD: password },
    stdio: 'inherit',
    windowsHide: true,
  });
  await db.user.create({ data: { name: 'Học sinh', username: 'hocvien' } });
  async function launch(options) {
    server = spawn(process.execPath, ['dist/main.js'], {
      env: options,
      stdio: ['ignore', 'pipe', 'inherit'],
      windowsHide: true,
    });
    await new Promise((ready, fail) => {
      const timer = setTimeout(() => fail(Error('Chờ BE quá 30 giây')), 30000);
      server.stdout.on('data', (line) => {
        if (line.toString().includes('ChunKai API ready')) {
          clearTimeout(timer);
          ready();
        }
      });
      server.once('exit', () => {
        clearTimeout(timer);
        fail(Error('Không khởi động được BE trên cổng 4011'));
      });
    });
  }
  const base = 'http://127.0.0.1:4011/api';
  await launch(production);
  const post = (path, body, source = origin) =>
    fetch(base + path, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'x-chunkai': 'web', origin: source, 'content-type': 'application/json' },
    });
  assert.equal((await (await fetch(base + '/auth/options')).json()).demo, false);
  assert.equal((await post('/auth/demo', { role: 'teacher' })).status, 403);
  assert.equal(
    (await post('/auth/login', { login: 'giaovien', password }, 'https://invalid.example')).status,
    403,
  );
  const owner = await post('/auth/login', { login: 'giaovien', password });
  assert.equal(owner.ok, true);
  assert.equal((await owner.json()).role, 'teacher');
  const cookie = owner.headers.get('set-cookie');
  assert(cookie && /HttpOnly/.test(cookie) && /Secure/.test(cookie));
  console.log('OK · production owner, origin, demo disabled, secure cookie');
  const stopped = once(server, 'exit');
  server.kill();
  await stopped;
  await launch(env);
  await verify(base);
} finally {
  if (server && server.exitCode === null && server.signalCode === null) {
    const closed = once(server, 'exit');
    server.kill();
    await closed;
  }
  await db.$executeRawUnsafe('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE');
  await db.$disconnect();
  for (const name of await readdir(dir)) await unlink(resolve(dir, name));
  await rmdir(dir);
}

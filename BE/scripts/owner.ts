import { db } from '../src/core';
import { hashPassword } from '../src/rules';
import { z } from 'zod';
async function create() {
  const { OWNER_USERNAME, OWNER_NAME, OWNER_PASSWORD, OWNER_EMAIL } = z
    .object({
      OWNER_USERNAME: z.string().regex(/^[a-z0-9._-]{3,50}$/),
      OWNER_PASSWORD: z.string().min(12).max(128),
      OWNER_NAME: z.string().min(2),
      OWNER_EMAIL: z.string().email().optional(),
    })
    .parse(process.env);
  if (await db.user.findFirst({ where: { role: 'teacher' } })) throw Error('Đã có giáo viên.');
  await db.user.create({
    data: {
      name: OWNER_NAME,
      username: OWNER_USERNAME,
      hash: await hashPassword(OWNER_PASSWORD),
      email: OWNER_EMAIL?.toLowerCase(),
      verified: !!OWNER_EMAIL,
      role: 'teacher',
    },
  });
  console.log('Đã tạo tài khoản giáo viên.');
}
create()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());

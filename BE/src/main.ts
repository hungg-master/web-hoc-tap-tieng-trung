import 'reflect-metadata';
import 'dotenv/config';
import { Module, Catch, HttpException, ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { json } from 'express';
import { ZodError } from 'zod';
import { session, AuthController } from './auth';
import { GradesController } from './grades';
import { ClassesController } from './classes';
import { WorkController } from './work';
import { ExamsController } from './exams';
import { FileController } from './files';
import { db } from './core';
@Catch()
class Errors implements ExceptionFilter {
  catch(err: unknown, ctx: ArgumentsHost) {
    const response = ctx.switchToHttp().getResponse();
    let message = 'Lỗi máy chủ. Vui lòng thử lại.',
      code = 500;
    if (err instanceof HttpException) {
      message = err.message;
      code = err.getStatus();
    } else if (err instanceof ZodError) {
      code = 400;
      message = err.issues[0].message;
    } else if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      ['P2025', 'P2002'].includes(err.code)
    ) {
      code = err.code === 'P2025' ? 404 : 409;
      message = code === 404 ? 'Không tìm thấy dữ liệu.' : 'Dữ liệu bị trùng. Vui lòng kiểm tra lại.';
    } else console.error(err instanceof Error ? err.name : 'Unhandled error');
    response.status(code).json({ message });
  }
}
@Module({
  controllers: [
    AuthController,
    GradesController,
    ClassesController,
    WorkController,
    ExamsController,
    FileController,
  ],
})
class AppModule {}
async function main() {
  const app = await NestFactory.create(AppModule, { logger: ['warn', 'error'], bodyParser: false });
  app.setGlobalPrefix('api');
  app.use(helmet({ contentSecurityPolicy: false, frameguard: { action: 'sameorigin' } }));
  app.use(json({ limit: '3mb' }));
  // The web container is the only API caller in the supplied reverse proxy setup.
  if (process.env.TRUST_PROXY_HOPS)
    app.getHttpAdapter().getInstance().set('trust proxy', Number(process.env.TRUST_PROXY_HOPS));
  else if (!process.env.HOST || process.env.HOST === '127.0.0.1')
    app.getHttpAdapter().getInstance().set('trust proxy', 'loopback');
  app.use(
    ['/api/auth/login', '/api/auth/forgot', '/api/auth/register', '/api/auth/redeem', '/api/auth/demo'],
    rateLimit({
      windowMs: 60 * 1000,
      limit: 90,
      message: { message: 'Quá nhiều yêu cầu. Hãy thử lại sau một phút.' },
    }),
  );
  app.use(session);
  app.useGlobalFilters(new Errors());
  if (process.env.NODE_ENV !== 'production') {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().setTitle('ChunKai').setVersion('1').build(),
    );
    SwaggerModule.setup('api/docs', app, doc);
  }
  await db.$connect();
  await db.session.deleteMany({ where: { until: { lt: new Date() } } });
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT || 4000), process.env.HOST || '127.0.0.1');
  console.log('ChunKai API ready');
}
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});

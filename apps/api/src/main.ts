import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn', 'log'] });
  app.setGlobalPrefix('api', { exclude: [] });
  app.enableCors({ origin: true });
  app.getHttpAdapter().getInstance().set('trust proxy', 1);
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  const port = Number(process.env.PORT || 8099);
  await app.listen(port, '127.0.0.1');
  console.log('Chấm Công API chạy ở http://127.0.0.1:' + port);
}
bootstrap();

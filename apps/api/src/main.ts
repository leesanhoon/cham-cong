import './instrument';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import express from 'express';
import * as path from 'path';
import { existsSync } from 'fs';
import { AppModule } from './app.module';
import { mountDownloads } from './downloads';
import { SentryFilter } from './sentry.filter';

const WEB_DIR = process.env.WEB_DIR || path.join(__dirname, '../../web/out');
const APP_DIR = process.env.APP_WEB_DIR || path.join(__dirname, '../../mobile/dist');

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn', 'log'] });
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new SentryFilter(app.getHttpAdapter()));
  app.enableCors({ origin: true });
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  const http = app.getHttpAdapter().getInstance() as express.Express;
  const longCache = (res: express.Response, p: string) => { if (p.includes('/_next/static/') || p.includes('/_expo/static/')) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'); };
  // Trang tải app nhân viên ở /download/ (APK Android + hướng dẫn iPhone + QR)
  mountDownloads(http);
  // App nhân viên (Expo web) ở /app — đường dẫn không có file thì trả index.html (SPA)
  if (existsSync(APP_DIR)) {
    http.use('/app', express.static(APP_DIR, { extensions: ['html'], setHeaders: longCache }));
    http.get(/^\/app(\/.*)?$/, (_req, res) => res.sendFile(path.join(APP_DIR, 'index.html')));
  }
  // Web quản trị (Next.js export) ở /
  if (existsSync(WEB_DIR)) http.use(express.static(WEB_DIR, { extensions: ['html'], setHeaders: longCache }));
  const port = Number(process.env.PORT || 8099);
  await app.listen(port, '127.0.0.1');
  console.log('Chấm Công API chạy ở http://127.0.0.1:' + port + (existsSync(WEB_DIR) ? ' (+ web)' : '') + (existsSync(APP_DIR) ? ' (+ app)' : ''));
}
bootstrap();

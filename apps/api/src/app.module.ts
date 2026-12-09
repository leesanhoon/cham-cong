import { Controller, Get, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ServeStaticModule } from '@nestjs/serve-static';
import * as path from 'path';
import { existsSync } from 'fs';
import { PrismaService } from './prisma.service';
import { AuthGuard, Public } from './common';
import { AuthController } from './auth.controller';
import { OwnerController } from './owner.controller';
import { OrgController } from './org.controller';
import { EmployeesController } from './employees.controller';
import { AttendanceController } from './attendance.controller';

@Controller('health')
class HealthController {
  constructor(private db: PrismaService) {}
  @Public() @Get() async health() { await this.db.sys.$queryRaw`SELECT 1`; return { ok: true, time: new Date().toISOString() }; }
}

const WEB_DIR = process.env.WEB_DIR || path.join(__dirname, '../../web/out');
const APP_DIR = process.env.APP_WEB_DIR || path.join(__dirname, '../../mobile/dist');
const statics = [];
if (existsSync(APP_DIR)) statics.push(ServeStaticModule.forRoot({ rootPath: APP_DIR, serveRoot: '/app', exclude: ['/api/{*any}'] }));
if (existsSync(WEB_DIR)) statics.push(ServeStaticModule.forRoot({ rootPath: WEB_DIR, exclude: ['/api/{*any}', '/app/{*any}'], serveStaticOptions: { extensions: ['html'] } }));

@Module({
  imports: [...statics],
  controllers: [HealthController, AuthController, OwnerController, OrgController, EmployeesController, AttendanceController],
  providers: [PrismaService, { provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}

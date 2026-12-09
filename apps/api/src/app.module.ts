import { Controller, Get, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PrismaService } from './prisma.service';
import { AuthGuard, Public } from './common';
import { AuthController } from './auth.controller';
import { OwnerController } from './owner.controller';
import { OrgController } from './org.controller';
import { EmployeesController } from './employees.controller';
import { AttendanceController } from './attendance.controller';
import { HrController } from './hr.controller';

@Controller('health')
class HealthController {
  constructor(private db: PrismaService) {}
  @Public() @Get() async health() { await this.db.sys.$queryRaw`SELECT 1`; return { ok: true, time: new Date().toISOString() }; }
}

@Module({
  controllers: [HealthController, AuthController, OwnerController, OrgController, EmployeesController, AttendanceController, HrController],
  providers: [PrismaService, { provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}

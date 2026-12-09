import { Body, ConflictException, Controller, Get, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { tenantCreateSchema } from '@cc/shared';
import { z } from 'zod';
import { PrismaService } from './prisma.service';
import { Allow, clearStatusCache, Me, parse, Principal } from './common';
import { audit } from './audit';
import { randomCode } from './util';

/** Trang chủ hệ thống: chỉ quản lý tài khoản công ty, KHÔNG đọc dữ liệu chấm công của khách. */
@Controller('owner/tenants')
@Allow('owner')
export class OwnerController {
  constructor(private db: PrismaService) {}

  @Get()
  async list() {
    const ts = await this.db.sys.tenant.findMany({ orderBy: { createdAt: 'asc' } });
    // Chỉ đếm số nhân viên đang làm (phục vụ tính phí) — không trả về chi tiết
    const counts = await this.db.sys.$queryRaw<{ tenant_id: string; n: bigint }[]>`SELECT tenant_id, count(*) n FROM employees WHERE status = 'active' GROUP BY tenant_id`;
    const m = new Map(counts.map((c) => [c.tenant_id, Number(c.n)]));
    return ts.map((t) => ({ ...t, employees: m.get(t.id) ?? 0 }));
  }

  @Post()
  async create(@Me() p: Principal, @Body() body: unknown) {
    const b = parse(tenantCreateSchema, body);
    if (await this.db.sys.tenant.findUnique({ where: { code: b.code } })) throw new ConflictException('Mã ' + b.code + ' đã có công ty dùng');
    const t = await this.db.sys.tenant.create({ data: { code: b.code, name: b.name, plan: b.plan, contactName: b.adminName, contactPhone: b.adminPhone } });
    const tempPassword = randomCode(8, 'abcdefghjkmnpqrstuvwxyz23456789');
    const activationCode = randomCode(6);
    const admin = await this.db.tenant(t.id, async (tx) => {
      const br = await tx.branch.create({ data: { tenantId: t.id, name: 'Trụ sở chính', address: '', lat: 10.7769, lng: 106.7009, radiusM: 100 } });
      const dp = await tx.department.create({ data: { tenantId: t.id, name: 'Ban Giám đốc' } });
      const sh = await tx.shift.create({ data: { tenantId: t.id, code: 'HC', name: 'Hành chính', start: '08:00', end: '17:00', breakMin: 60, graceMin: 5 } });
      const e = await tx.employee.create({ data: { tenantId: t.id, code: b.code.slice(0, 2) + '0001', name: b.adminName, phone: b.adminPhone, email: b.adminEmail || null,
        departmentId: dp.id, branchId: br.id, title: 'Quản trị', role: 'admin', passwordHash: await bcrypt.hash(tempPassword, 10), activationCode, defaultShiftId: sh.id, daysOff: [0] } });
      await tx.department.update({ where: { id: dp.id }, data: { headId: e.id } });
      await audit(tx, { kind: 'owner', sub: p.sub, tid: t.id, name: 'Chủ hệ thống' }, 'tenant.create', { name: b.name });
      return e;
    });
    return { tenant: t, admin: { name: admin.name, phone: admin.phone, login: admin.phone, tempPassword, activationCode } };
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() body: unknown) {
    const b = parse(z.object({ status: z.enum(['active', 'locked']).optional(), plan: z.enum(['trial', 'standard', 'business']).optional(), name: z.string().trim().min(2).optional() }), body);
    const t = await this.db.sys.tenant.findUnique({ where: { id } }); if (!t) throw new NotFoundException();
    const r = await this.db.sys.tenant.update({ where: { id }, data: b });
    clearStatusCache();
    return r;
  }
}

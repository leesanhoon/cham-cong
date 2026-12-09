import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, NotFoundException, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { addDays, branchSchema, departmentSchema, normBssid, scheduleSetSchema, shiftSchema } from '@cc/shared';
import { z } from 'zod';
import { PrismaService } from './prisma.service';
import { Allow, Me, parse, Principal, tid } from './common';
import { audit, diff } from './audit';
import { deptScope, empWhere } from './scope';
import { shiftMap } from './shifts.logic';
import { isOvernight } from '@cc/shared';

@Controller()
@Allow('manager')
export class OrgController {
  constructor(private db: PrismaService) {}

  // ---------- Phòng ban ----------
  @Get('departments')
  departments(@Me() p: Principal) {
    return this.db.tenant(tid(p), async (tx) => {
      const [ds, counts] = await Promise.all([tx.department.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }), tx.employee.groupBy({ by: ['departmentId'], where: { status: 'active' }, _count: true })]);
      const m = new Map(counts.map((c) => [c.departmentId, c._count]));
      return ds.map((d) => ({ ...d, employees: m.get(d.id) ?? 0 }));
    });
  }
  @Post('departments') @Allow('admin')
  createDept(@Me() p: Principal, @Body() body: unknown) {
    const b = parse(departmentSchema, body);
    return this.db.tenant(tid(p), async (tx) => { const d = await tx.department.create({ data: { tenantId: p.tid!, ...b } }); await audit(tx, p, 'department.create', { name: d.name }); return d; });
  }
  @Patch('departments/:id') @Allow('admin')
  updateDept(@Me() p: Principal, @Param('id') id: string, @Body() body: unknown) {
    const b = parse(departmentSchema.partial(), body);
    return this.db.tenant(tid(p), async (tx) => {
      const d = await tx.department.findUnique({ where: { id } }); if (!d) throw new NotFoundException();
      if (b.parentId) { // chống vòng lặp cha-con
        const all = await tx.department.findMany({ select: { id: true, parentId: true } }); let cur: string | null | undefined = b.parentId;
        while (cur) { if (cur === id) throw new BadRequestException('Không thể đặt phòng con làm phòng cha'); cur = all.find((x) => x.id === cur)?.parentId; }
      }
      const r = await tx.department.update({ where: { id }, data: b }); await audit(tx, p, 'department.update', { name: r.name, changes: diff(d, b) }); return r;
    });
  }
  @Delete('departments/:id') @Allow('admin')
  deleteDept(@Me() p: Principal, @Param('id') id: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const d = await tx.department.findUnique({ where: { id } }); if (!d) throw new NotFoundException();
      if (!d.parentId) throw new BadRequestException('Không xoá được phòng gốc');
      const n = (await tx.employee.count({ where: { departmentId: id } })) + (await tx.department.count({ where: { parentId: id } }));
      if (n) throw new ConflictException('Phòng còn nhân viên hoặc phòng con, chuyển họ sang phòng khác trước');
      await tx.department.delete({ where: { id } }); await audit(tx, p, 'department.delete', { name: d.name }); return { ok: true };
    });
  }

  // ---------- Chi nhánh ----------
  @Get('branches')
  branches(@Me() p: Principal) {
    return this.db.tenant(tid(p), async (tx) => {
      const [bs, counts] = await Promise.all([tx.branch.findMany({ orderBy: { name: 'asc' } }), tx.employee.groupBy({ by: ['branchId'], where: { status: 'active' }, _count: true })]);
      const m = new Map(counts.map((c) => [c.branchId, c._count]));
      return bs.map((b) => ({ ...b, employees: m.get(b.id) ?? 0 }));
    });
  }
  @Post('branches') @Allow('admin')
  createBranch(@Me() p: Principal, @Body() body: unknown) {
    const b = parse(branchSchema, body); b.wifi = (b.wifi ?? []).map((w) => ({ ...w, bssid: normBssid(w.bssid) }));
    return this.db.tenant(tid(p), async (tx) => { const r = await tx.branch.create({ data: { tenantId: p.tid!, ...b } }); await audit(tx, p, 'branch.create', { name: r.name }); return r; });
  }
  @Patch('branches/:id') @Allow('admin')
  updateBranch(@Me() p: Principal, @Param('id') id: string, @Body() body: unknown) {
    const b = parse(branchSchema.partial(), body); if (b.wifi) b.wifi = b.wifi.map((w) => ({ ...w, bssid: normBssid(w.bssid) }));
    return this.db.tenant(tid(p), async (tx) => {
      const o = await tx.branch.findUnique({ where: { id } }); if (!o) throw new NotFoundException();
      const r = await tx.branch.update({ where: { id }, data: b }); await audit(tx, p, 'branch.update', { name: r.name, changes: diff(o, b) }); return r;
    });
  }
  @Delete('branches/:id') @Allow('admin')
  deleteBranch(@Me() p: Principal, @Param('id') id: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const o = await tx.branch.findUnique({ where: { id } }); if (!o) throw new NotFoundException();
      if (await tx.employee.count({ where: { branchId: id } })) throw new ConflictException('Chi nhánh còn nhân viên');
      if (await tx.punch.count({ where: { branchId: id } })) throw new ConflictException('Chi nhánh đã có dữ liệu chấm công, không xoá được');
      await tx.branch.delete({ where: { id } }); await audit(tx, p, 'branch.delete', { name: o.name }); return { ok: true };
    });
  }

  // ---------- Ca ----------
  @Get('shifts')
  shifts(@Me() p: Principal) { return this.db.tenant(tid(p), (tx) => tx.shift.findMany({ where: { archived: false }, orderBy: { start: 'asc' } })); }
  @Post('shifts') @Allow('admin')
  createShift(@Me() p: Principal, @Body() body: unknown) {
    const b = parse(shiftSchema, body);
    return this.db.tenant(tid(p), async (tx) => {
      if (await tx.shift.findFirst({ where: { code: b.code } })) throw new ConflictException('Mã ca ' + b.code + ' đã có');
      const r = await tx.shift.create({ data: { tenantId: p.tid!, ...b, overnight: isOvernight(b) } }); await audit(tx, p, 'shift.create', { name: r.name }); return r;
    });
  }
  @Patch('shifts/:id') @Allow('admin')
  updateShift(@Me() p: Principal, @Param('id') id: string, @Body() body: unknown) {
    const b = parse(shiftSchema.partial(), body);
    return this.db.tenant(tid(p), async (tx) => {
      const o = await tx.shift.findUnique({ where: { id } }); if (!o) throw new NotFoundException();
      const m = { ...o, ...b };
      const r = await tx.shift.update({ where: { id }, data: { ...b, overnight: isOvernight(m) } }); await audit(tx, p, 'shift.update', { name: r.name, changes: diff(o, b) }); return r;
    });
  }
  @Delete('shifts/:id') @Allow('admin')
  archiveShift(@Me() p: Principal, @Param('id') id: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const o = await tx.shift.findUnique({ where: { id } }); if (!o) throw new NotFoundException();
      await tx.shift.update({ where: { id }, data: { archived: true } }); await tx.employee.updateMany({ where: { defaultShiftId: id }, data: { defaultShiftId: null } });
      await audit(tx, p, 'shift.archive', { name: o.name }); return { ok: true };
    });
  }

  // ---------- Xếp ca ----------
  @Get('schedule')
  schedule(@Me() p: Principal, @Query('from') from: string, @Query('days') days = '7', @Query('departmentId') departmentId?: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from || '')) throw new BadRequestException('from=YYYY-MM-DD');
    const n = Math.min(42, Math.max(1, Number(days) || 7));
    return this.db.tenant(tid(p), async (tx) => {
      const scope = await deptScope(tx, p);
      if (departmentId && scope && !scope.includes(departmentId)) throw new ForbiddenException();
      const emps = await tx.employee.findMany({ where: { status: 'active', ...empWhere(scope), ...(departmentId ? { departmentId } : {}) }, orderBy: { code: 'asc' }, select: { id: true, code: true, name: true, departmentId: true, defaultShiftId: true, daysOff: true } });
      const dates = Array.from({ length: n }, (_, i) => addDays(from, i));
      const m = await shiftMap(tx, emps, dates);
      return { dates, employees: emps.map((e) => ({ ...e, days: dates.map((d) => m.get(e.id + '|' + d)) })) };
    });
  }
  @Put('schedule')
  setSchedule(@Me() p: Principal, @Body() body: unknown) {
    const b = parse(scheduleSetSchema, body);
    return this.db.tenant(tid(p), async (tx) => {
      const scope = await deptScope(tx, p);
      const ids = [...new Set(b.items.map((i) => i.employeeId))];
      const ok = await tx.employee.count({ where: { id: { in: ids }, ...empWhere(scope) } });
      if (ok !== ids.length) throw new ForbiddenException('Có nhân viên ngoài phạm vi quản lý của bạn');
      for (const it of b.items) await tx.schedule.upsert({ where: { employeeId_date: { employeeId: it.employeeId, date: it.date } }, create: { tenantId: p.tid!, ...it }, update: { shiftId: it.shiftId } });
      await audit(tx, p, 'schedule.set', { count: b.items.length, employees: ids.length, from: b.items.map((i) => i.date).sort()[0], to: b.items.map((i) => i.date).sort().pop() });
      return { ok: true, count: b.items.length };
    });
  }
  @Post('schedule/reset')
  resetSchedule(@Me() p: Principal, @Body() body: unknown) {
    const b = parse(z.object({ employeeIds: z.array(z.string().uuid()).min(1), from: z.string(), to: z.string() }), body);
    return this.db.tenant(tid(p), async (tx) => {
      const scope = await deptScope(tx, p);
      const ok = await tx.employee.count({ where: { id: { in: b.employeeIds }, ...empWhere(scope) } });
      if (ok !== b.employeeIds.length) throw new ForbiddenException();
      const r = await tx.schedule.deleteMany({ where: { employeeId: { in: b.employeeIds }, date: { gte: b.from, lte: b.to } } });
      await audit(tx, p, 'schedule.reset', { count: r.count }); return { ok: true, count: r.count };
    });
  }
}

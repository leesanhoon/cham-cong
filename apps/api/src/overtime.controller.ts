/* Tăng ca: quét từ dữ liệu chấm công, danh sách chờ duyệt, duyệt/từ chối.
   Số phút tăng ca không phải dữ liệu lương → quản lý được xem/duyệt cho phòng mình (như duyệt công). */
import { BadRequestException, Body, Controller, ForbiddenException, Get, Post, Query } from '@nestjs/common';
import { localDate, localTime, otRateFor, otReviewSchema, otScanSchema } from '@cc/shared';
import { z } from 'zod';
import { PrismaService } from './prisma.service';
import { Allow, Me, parse, Principal, tid } from './common';
import { audit } from './audit';
import { deptScope, empWhere } from './scope';
import { monthRange, scanOvertime, settingsFor } from './payroll.logic';

const manualSchema = z.object({ employeeId: z.string().uuid(), workDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), minutes: z.number().int().min(1).max(1440), note: z.string().trim().max(300).default('') });

@Controller('overtime')
@Allow('manager')
export class OvertimeController {
  constructor(private db: PrismaService) {}

  @Get()
  list(@Me() p: Principal, @Query('status') status = 'pending', @Query('month') month?: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const scope = await deptScope(tx, p);
      const emps = await tx.employee.findMany({ where: empWhere(scope), select: { id: true, code: true, name: true, departmentId: true, color: true } });
      const where: any = { employeeId: { in: emps.map((e) => e.id) } };
      if (status === 'pending') where.status = 'pending'; else if (status === 'done') where.status = { in: ['approved', 'rejected'] };
      if (month && /^\d{4}-\d{2}$/.test(month)) { const r = monthRange(month); where.workDate = { gte: r.first, lte: r.last }; }
      const rows = await tx.overtimeRequest.findMany({ where, orderBy: [{ workDate: 'desc' }], take: 500 });
      const em = new Map(emps.map((e) => [e.id, e]));
      // giờ vào/ra + loại ngày (thường/nghỉ/lễ) để người duyệt đối chiếu
      const dates = [...new Set(rows.map((r) => r.workDate))];
      const [punches, hols, s] = await Promise.all([
        rows.length ? tx.punch.findMany({ where: { employeeId: { in: [...new Set(rows.map((r) => r.employeeId))] }, workDate: { in: dates }, status: { not: 'rejected' } }, select: { employeeId: true, workDate: true, type: true, at: true, shiftId: true } }) : Promise.resolve([]),
        tx.holiday.findMany({ where: { date: { in: dates }, paid: true } }),
        settingsFor(tx, month && /^\d{4}-\d{2}$/.test(month) ? month : localDate(new Date()).slice(0, 7)),
      ]);
      const shifts = new Map((await tx.shift.findMany({ select: { id: true, code: true } })).map((x) => [x.id, x.code]));
      const holidays = new Set(hols.map((h) => h.date));
      const pk = new Map<string, { in?: Date; out?: Date; shift?: string }>();
      for (const x of punches) { const k = x.employeeId + '|' + x.workDate; const v = pk.get(k) ?? {}; if (x.type === 'in' && (!v.in || x.at < v.in)) v.in = x.at; if (x.type === 'out' && (!v.out || x.at > v.out)) v.out = x.at; if (x.shiftId) v.shift = shifts.get(x.shiftId); pk.set(k, v); }
      return rows.map((r) => { const v = pk.get(r.employeeId + '|' + r.workDate) ?? {}; const scheduled = !r.note.startsWith('Làm ngày nghỉ');
        return { ...r, employee: em.get(r.employeeId), dayType: otRateFor(r.workDate, scheduled, holidays, s.data).dayType, detail: { in: v.in ? localTime(v.in) : null, out: v.out ? localTime(v.out) : null, shift: scheduled ? v.shift ?? null : null } }; });
    });
  }

  /** Quét dữ liệu chấm công của tháng → tạo yêu cầu tăng ca 'chờ duyệt' (phạm vi phòng của quản lý) */
  @Post('scan')
  scan(@Me() p: Principal, @Body() body: unknown) {
    const b = parse(otScanSchema, body);
    return this.db.tenant(tid(p), async (tx) => {
      const scope = await deptScope(tx, p);
      const ids = scope ? (await tx.employee.findMany({ where: empWhere(scope), select: { id: true } })).map((e) => e.id) : null;
      const r = await scanOvertime(tx, p.tid!, b.month, ids, localDate(new Date()));
      await audit(tx, p, 'overtime.scan', { month: b.month, ...r }); return r;
    });
  }

  /** Thêm tay (vd làm thêm ngoài app) — chờ duyệt */
  @Post('manual')
  manual(@Me() p: Principal, @Body() body: unknown) {
    const b = parse(manualSchema, body);
    return this.db.tenant(tid(p), async (tx) => {
      const scope = await deptScope(tx, p);
      const e = await tx.employee.findFirst({ where: { id: b.employeeId, ...empWhere(scope) } }); if (!e) throw new ForbiddenException();
      const old = await tx.overtimeRequest.findUnique({ where: { employeeId_workDate: { employeeId: b.employeeId, workDate: b.workDate } } });
      if (old && old.status !== 'pending') throw new BadRequestException('Ngày này đã duyệt/từ chối tăng ca');
      const r = old ? await tx.overtimeRequest.update({ where: { id: old.id }, data: { minutesRequested: b.minutes, note: b.note, source: 'manual' } })
        : await tx.overtimeRequest.create({ data: { tenantId: p.tid!, employeeId: b.employeeId, workDate: b.workDate, minutesRequested: b.minutes, note: b.note, source: 'manual' } });
      await audit(tx, p, 'overtime.manual', { employee: e.name, date: b.workDate, minutes: b.minutes }); return r;
    });
  }

  @Post('review')
  review(@Me() p: Principal, @Body() body: unknown) {
    const b = parse(otReviewSchema, body);
    if (b.action === 'reject' && !b.reason) throw new BadRequestException('Cần ghi lý do từ chối');
    return this.db.tenant(tid(p), async (tx) => {
      const scope = await deptScope(tx, p);
      const rows = await tx.overtimeRequest.findMany({ where: { id: { in: b.ids }, status: 'pending' } });
      const allowed = new Set((await tx.employee.findMany({ where: { id: { in: rows.map((r) => r.employeeId) }, ...empWhere(scope) }, select: { id: true } })).map((e) => e.id));
      const ok = rows.filter((r) => allowed.has(r.employeeId) && r.employeeId !== p.sub); // không tự duyệt cho mình
      // tháng đã chốt lương → không đổi được
      const months = [...new Set(ok.map((r) => r.workDate.slice(0, 7)))];
      const locked = new Set((await tx.payrollRun.findMany({ where: { month: { in: months }, status: { not: 'nhap' } }, select: { month: true } })).map((r) => r.month));
      const ok2 = ok.filter((r) => !locked.has(r.workDate.slice(0, 7)));
      for (const r of ok2) await tx.overtimeRequest.update({ where: { id: r.id }, data: { status: b.action === 'approve' ? 'approved' : 'rejected', minutesApproved: b.action === 'approve' ? Math.min(b.minutes ?? r.minutesRequested, r.minutesRequested) : 0, approvedBy: p.sub, approvedAt: new Date(), reviewReason: b.reason || null } });
      await audit(tx, p, 'overtime.' + b.action, { count: ok2.length, minutes: b.minutes, reason: b.reason });
      return { updated: ok2.length, skipped: b.ids.length - ok2.length, lockedMonths: [...locked] };
    });
  }
}

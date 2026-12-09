/* Nghỉ phép & giải trình chấm công.
   - Nhân viên: xem số dư, tạo/huỷ đơn nghỉ, gửi giải trình (me/leave, me/explanations).
   - Quản lý: duyệt/từ chối trong phạm vi phòng ban mình (không tự duyệt cho mình); admin: tất cả + chỉnh số ngày phép, loại nghỉ, cài đặt.
   - Đơn chạm vào tháng đã chốt lương → 409. Duyệt giải trình quên chấm tạo lần chấm mới nguồn 'giai_trinh', KHÔNG sửa/xoá lần chấm gốc. */
import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { promises as fs } from 'fs';
import * as path from 'path';
import { addDays, EXPLAIN_LIMITED, EXPLAIN_TYPE_LABEL, explanationSchema, LEAVE_PART_LABEL, leaveAdjustSchema, leaveRequestAdminSchema, leaveRequestSchema, leaveReviewSchema, leaveSettingsSchema, leaveTypeSchema, localDate, mergeLeaveSettings, monthDays } from '@cc/shared';
import { PrismaService, Tx } from './prisma.service';
import { Allow, Me, parse, Principal, tid } from './common';
import { audit } from './audit';
import { deptScope, empWhere } from './scope';
import { DATA_DIR } from './attendance.controller';
import { MAX_DOC_BYTES, sniff } from './hr.controller';
import { assertNotLocked, balanceOf, balancesFor, datesOf, ensureLeaveTypes, explanationPunches, leaveDates, leaveSettings, lockedMonths } from './leave.logic';

const LEAVE_DIR = () => path.join(DATA_DIR, 'leave');
const today = () => localDate(new Date());
const fixName = (n: string) => { try { const u = Buffer.from(n, 'latin1').toString('utf8'); return u.includes('\ufffd') ? n : u; } catch { return n; } };
const EMP_SEL = { id: true, code: true, name: true, departmentId: true, color: true, joinedAt: true, defaultShiftId: true, daysOff: true, branchId: true, title: true } as const;
type EmpRow = { id: string; code: string; name: string; departmentId: string; color: string; joinedAt: string | null; defaultShiftId: string | null; daysOff: number[]; branchId: string; title: string };

const pubType = (t: any) => ({ id: t.id, key: t.key, name: t.name, cell: t.cell, paid: t.paid, usesBalance: t.usesBalance, countsAsWork: t.countsAsWork, requiresDocument: t.requiresDocument, maxDaysPerRequest: t.maxDaysPerRequest, color: t.color, sortOrder: t.sortOrder, note: t.note, archived: t.archived });
const pubReq = (r: any, emp?: any, type?: any) => ({ id: r.id, employeeId: r.employeeId, leaveTypeId: r.leaveTypeId, fromDate: r.fromDate, toDate: r.toDate, part: r.part, partLabel: LEAVE_PART_LABEL[r.part as 'full'], days: r.days, dates: r.dates,
  reason: r.reason, status: r.status, hasFile: !!r.filePath, mime: r.mime, originalName: r.originalName, createdBy: r.createdBy, reviewedBy: r.reviewedBy, reviewedAt: r.reviewedAt, reviewReason: r.reviewReason, cancelledAt: r.cancelledAt, createdAt: r.createdAt,
  ...(emp ? { employee: { id: emp.id, code: emp.code, name: emp.name, departmentId: emp.departmentId, color: emp.color } } : {}), ...(type ? { type: pubType(type) } : {}) });
const pubExp = (x: any, emp?: any) => ({ id: x.id, employeeId: x.employeeId, workDate: x.workDate, type: x.type, typeLabel: EXPLAIN_TYPE_LABEL[x.type as 'quen_vao'], inTime: x.inTime, outTime: x.outTime, reason: x.reason, status: x.status, overLimit: x.overLimit,
  punchIds: x.punchIds, reviewedBy: x.reviewedBy, reviewedAt: x.reviewedAt, reviewReason: x.reviewReason, createdAt: x.createdAt, createdBy: x.createdBy,
  ...(emp ? { employee: { id: emp.id, code: emp.code, name: emp.name, departmentId: emp.departmentId, color: emp.color } } : {}) });

function readFileUpload(file?: Express.Multer.File) {
  if (!file) return null;
  const original = fixName(file.originalname || 'file').slice(0, 200);
  const kind = sniff(file.buffer);
  if (!kind) throw new BadRequestException('Chỉ nhận file PDF, JPG, PNG hoặc WEBP');
  if (file.size > MAX_DOC_BYTES) throw new BadRequestException('File quá lớn (tối đa 10 MB)');
  return { original, kind, buf: file.buffer, size: file.size };
}

@Controller()
export class LeaveController {
  constructor(private db: PrismaService) {}

  // ---------- dùng chung ----------
  private async scopeEmps(tx: Tx, p: Principal): Promise<EmpRow[]> {
    const scope = await deptScope(tx, p);
    return (await tx.employee.findMany({ where: empWhere(scope), select: EMP_SEL, orderBy: { code: 'asc' } })) as EmpRow[];
  }
  private async empInScope(tx: Tx, p: Principal, id: string): Promise<EmpRow> {
    const scope = await deptScope(tx, p);
    const e = await tx.employee.findFirst({ where: { id, ...empWhere(scope) }, select: EMP_SEL });
    if (!e) throw new NotFoundException('Không tìm thấy nhân viên (hoặc ngoài phạm vi quản lý)');
    return e as EmpRow;
  }

  /** Kiểm tra + chuẩn bị đơn nghỉ: đếm ngày có ca, giới hạn mỗi lần, trùng ngày, số dư */
  private async prepare(tx: Tx, emp: EmpRow, b: { leaveTypeId: string; fromDate: string; toDate: string; part?: 'full' | 'am' | 'pm' }) {
    const type = await tx.leaveType.findUnique({ where: { id: b.leaveTypeId } });
    if (!type || type.archived) throw new BadRequestException('Loại nghỉ không hợp lệ');
    if (b.toDate > addDays(b.fromDate, 366)) throw new BadRequestException('Khoảng nghỉ tối đa 1 năm');
    const part = b.part ?? 'full';
    const { dates, days } = await leaveDates(tx, emp, b.fromDate, b.toDate, part);
    if (!dates.length) throw new BadRequestException('Không có ngày làm việc nào trong khoảng đã chọn (ngày nghỉ hằng tuần / ngày lễ không tính)');
    if (type.maxDaysPerRequest != null && days > type.maxDaysPerRequest) throw new BadRequestException(`${type.name}: tối đa ${type.maxDaysPerRequest} ngày mỗi lần (đơn này ${days} ngày)`);
    // trùng ngày với đơn khác đang chờ/đã duyệt (nửa sáng + nửa chiều cùng ngày thì được)
    const others = await tx.leaveRequest.findMany({ where: { employeeId: emp.id, status: { in: ['pending', 'approved'] }, fromDate: { lte: b.toDate }, toDate: { gte: b.fromDate } } });
    for (const o of others) {
      const od = new Set(datesOf(o).map((d) => d.date));
      const clash = dates.find((d) => od.has(d.date) && !(o.part !== 'full' && part !== 'full' && o.part !== part));
      if (clash) throw new ConflictException(`Trùng ngày ${clash.date.split('-').reverse().join('/')} với đơn nghỉ khác`);
    }
    return { type, dates, days };
  }
  private async checkBalance(tx: Tx, emp: EmpRow, type: { usesBalance: boolean }, dates: { date: string; w: number }[], excludeId?: string) {
    if (!type.usesBalance) return;
    const s = await leaveSettings(tx); if (s.allowNegative) return;
    const byYear = new Map<number, number>(); for (const d of dates) { const y = Number(d.date.slice(0, 4)); byYear.set(y, (byYear.get(y) ?? 0) + d.w); }
    for (const [y, need] of byYear) {
      const b = await balanceOf(tx, emp, y, s, excludeId);
      if (b.remaining < need) throw new BadRequestException(`Không đủ ngày phép năm ${y}: còn ${b.remaining} ngày, đơn cần ${need} ngày`);
    }
  }
  private async saveFile(t: string, id: string, f: ReturnType<typeof readFileUpload>) {
    if (!f) return null;
    const rel = path.join(t, id + '.' + f.kind.ext); const abs = path.join(LEAVE_DIR(), rel);
    await fs.mkdir(path.dirname(abs), { recursive: true }); await fs.writeFile(abs, f.buf);
    return { filePath: rel, mime: f.kind.mime, originalName: f.original, abs };
  }

  private async createRequest(p: Principal, empId: string, body: unknown, file: Express.Multer.File | undefined, onBehalf: boolean, approve: boolean) {
    const b = parse(leaveRequestSchema, body);
    const up = readFileUpload(file);
    const t = tid(p); let written: string | null = null;
    try {
      return await this.db.tenant(t, async (tx) => {
        const emp = onBehalf ? await this.empInScope(tx, p, empId) : ((await tx.employee.findUnique({ where: { id: p.sub }, select: EMP_SEL })) as EmpRow);
        if (onBehalf && approve && emp.id === p.sub) throw new ForbiddenException('Không tự duyệt đơn của chính mình');
        const { type, dates, days } = await this.prepare(tx, emp, b);
        if (type.requiresDocument && !up && !onBehalf) throw new BadRequestException(`${type.name}: cần đính kèm giấy tờ (ảnh/PDF)`);
        await this.checkBalance(tx, emp, type, dates);
        if (approve) await assertNotLocked(tx, dates.map((d) => d.date));
        let r = await tx.leaveRequest.create({ data: { tenantId: t, employeeId: emp.id, leaveTypeId: type.id, fromDate: b.fromDate, toDate: b.toDate, part: b.part ?? 'full', days, dates: dates as any, reason: b.reason, createdBy: p.sub,
          ...(approve ? { status: 'approved', reviewedBy: p.sub, reviewedAt: new Date() } : {}) } });
        const f = await this.saveFile(t, r.id, up);
        if (f) { written = f.abs; r = await tx.leaveRequest.update({ where: { id: r.id }, data: { filePath: f.filePath, mime: f.mime, originalName: f.originalName } }); }
        await audit(tx, p, approve ? 'leave.create_approved' : 'leave.create', { employee: emp.name, code: emp.code, type: type.name, from: b.fromDate, to: b.toDate, part: b.part, days });
        return pubReq(r, emp, type);
      });
    } catch (e) { if (written) await fs.rm(written, { force: true }); throw e; }
  }

  // ================= APP NHÂN VIÊN =================
  @Get('me/leave') @Allow('staff')
  myLeave(@Me() p: Principal, @Query('year') year?: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const e = (await tx.employee.findUnique({ where: { id: p.sub }, select: EMP_SEL })) as EmpRow; if (!e) throw new NotFoundException();
      const y = Number(year) || Number(today().slice(0, 4));
      const s = await leaveSettings(tx);
      const [balance, types, reqs, exps] = await Promise.all([
        balanceOf(tx, e, y, s), tx.leaveType.findMany({ where: { archived: false }, orderBy: { sortOrder: 'asc' } }),
        tx.leaveRequest.findMany({ where: { employeeId: e.id }, orderBy: { fromDate: 'desc' }, take: 100 }),
        tx.attendanceExplanation.findMany({ where: { employeeId: e.id }, orderBy: { workDate: 'desc' }, take: 100 }),
      ]);
      const tById = new Map(types.map((t) => [t.id, t]));
      const allTypes = new Map((await tx.leaveType.findMany()).map((t) => [t.id, t]));
      const m = today().slice(0, 7);
      const monthUsed = exps.filter((x) => x.workDate.startsWith(m) && ['pending', 'approved'].includes(x.status) && EXPLAIN_LIMITED.includes(x.type as any)).length;
      return { year: y, today: today(), balance, types: types.map(pubType), requests: reqs.map((r) => pubReq(r, undefined, allTypes.get(r.leaveTypeId) ?? tById.get(r.leaveTypeId))), explanations: exps.map((x) => pubExp(x)),
        settings: { explainWindowDays: s.explainWindowDays, explainMonthlyLimit: s.explainMonthlyLimit, allowNegative: s.allowNegative }, explainUsedThisMonth: monthUsed };
    });
  }

  /** Xem trước số ngày tính nghỉ (ngày có ca, bỏ lễ / ngày nghỉ) */
  @Get('leave/preview') @Allow('staff')
  preview(@Me() p: Principal, @Query('from') from: string, @Query('to') to: string, @Query('part') part = 'full', @Query('employeeId') employeeId?: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from || '') || !/^\d{4}-\d{2}-\d{2}$/.test(to || '') || to < from) throw new BadRequestException('from/to=YYYY-MM-DD');
    if (!['full', 'am', 'pm'].includes(part)) throw new BadRequestException('part');
    return this.db.tenant(tid(p), async (tx) => {
      const emp = employeeId && p.role !== 'staff' ? await this.empInScope(tx, p, employeeId) : ((await tx.employee.findUnique({ where: { id: p.sub }, select: EMP_SEL })) as EmpRow);
      return leaveDates(tx, emp, from, to > addDays(from, 366) ? addDays(from, 366) : to, part as 'full');
    });
  }

  /** multipart: field "data" (JSON leaveRequestSchema) + file "file" (ảnh/PDF, không bắt buộc) — hoặc JSON thường */
  @Post('me/leave') @Allow('staff')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_DOC_BYTES, files: 1 } }))
  createMine(@Me() p: Principal, @Body() body: any, @UploadedFile() file?: Express.Multer.File) {
    return this.createRequest(p, p.sub, bodyOf(body), file, false, false);
  }

  @Post('me/leave/:id/cancel') @Allow('staff')
  cancelMine(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const r = await tx.leaveRequest.findUnique({ where: { id } });
      if (!r || r.employeeId !== p.sub) throw new NotFoundException();
      return this.doCancel(tx, p, r, false);
    });
  }

  private async doCancel(tx: Tx, p: Principal, r: any, admin: boolean) {
    if (r.status === 'pending') { /* luôn huỷ được */ }
    else if (r.status === 'approved') {
      if (!admin && r.fromDate <= today()) throw new BadRequestException('Đơn đã duyệt chỉ huỷ được trước ngày bắt đầu nghỉ — liên hệ quản lý');
      await assertNotLocked(tx, datesOf(r).map((d) => d.date));
    } else throw new ConflictException('Đơn đã ' + (r.status === 'rejected' ? 'bị từ chối' : 'huỷ'));
    const u = await tx.leaveRequest.update({ where: { id: r.id }, data: { status: 'cancelled', cancelledBy: p.sub, cancelledAt: new Date() } });
    await audit(tx, p, 'leave.cancel', { id: r.id, from: r.fromDate, to: r.toDate, days: r.days, was: r.status });
    return pubReq(u);
  }

  @Post('me/explanations') @Allow('staff')
  createExplanation(@Me() p: Principal, @Body() body: unknown) {
    const b = parse(explanationSchema, body);
    return this.db.tenant(tid(p), async (tx) => {
      const s = await leaveSettings(tx); const td = today();
      if (b.workDate > td) throw new BadRequestException('Không giải trình cho ngày tương lai');
      if (b.workDate < addDays(td, -s.explainWindowDays)) throw new BadRequestException(`Chỉ giải trình trong ${s.explainWindowDays} ngày gần nhất`);
      await assertNotLocked(tx, [b.workDate]);
      const e = (await tx.employee.findUnique({ where: { id: p.sub }, select: EMP_SEL })) as EmpRow;
      const dup = await tx.attendanceExplanation.findFirst({ where: { employeeId: e.id, workDate: b.workDate, type: b.type, status: { in: ['pending', 'approved'] } } });
      if (dup) throw new ConflictException('Đã có giải trình loại này cho ngày đó');
      let overLimit = false;
      if (EXPLAIN_LIMITED.includes(b.type)) {
        const m = b.workDate.slice(0, 7);
        const n = await tx.attendanceExplanation.count({ where: { employeeId: e.id, type: { in: EXPLAIN_LIMITED }, status: { in: ['pending', 'approved'] }, workDate: { gte: m + '-01', lte: m + '-31' } } });
        overLimit = n >= s.explainMonthlyLimit;
      }
      const x = await tx.attendanceExplanation.create({ data: { tenantId: p.tid!, employeeId: e.id, workDate: b.workDate, type: b.type, inTime: b.type === 'quen_ra' ? null : b.inTime ?? null, outTime: b.type === 'quen_vao' ? null : b.outTime ?? null, reason: b.reason, overLimit, createdBy: p.sub } });
      await audit(tx, p, 'explanation.create', { date: b.workDate, type: b.type, overLimit });
      return pubExp(x);
    });
  }

  @Post('me/explanations/:id/cancel') @Allow('staff')
  cancelExplanation(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const x = await tx.attendanceExplanation.findUnique({ where: { id } });
      if (!x || x.employeeId !== p.sub) throw new NotFoundException();
      if (x.status !== 'pending') throw new ConflictException('Chỉ huỷ được giải trình đang chờ duyệt');
      const u = await tx.attendanceExplanation.update({ where: { id }, data: { status: 'cancelled' } });
      await audit(tx, p, 'explanation.cancel', { date: x.workDate, type: x.type });
      return pubExp(u);
    });
  }

  // ================= QUẢN LÝ / ADMIN =================
  @Get('leave/types') @Allow('staff')
  types(@Me() p: Principal) {
    return this.db.tenant(tid(p), async (tx) => (await tx.leaveType.findMany({ orderBy: { sortOrder: 'asc' } })).map(pubType));
  }
  @Post('leave/types') @Allow('admin')
  createType(@Me() p: Principal, @Body() body: unknown) {
    const b = parse(leaveTypeSchema, body);
    return this.db.tenant(tid(p), async (tx) => {
      const t = await tx.leaveType.create({ data: { tenantId: p.tid!, ...b, archived: b.archived ?? false } });
      await audit(tx, p, 'leave_type.create', { name: t.name }); return pubType(t);
    });
  }
  @Put('leave/types/:id') @Allow('admin')
  updateType(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(leaveTypeSchema, body);
    return this.db.tenant(tid(p), async (tx) => {
      const old = await tx.leaveType.findUnique({ where: { id } }); if (!old) throw new NotFoundException();
      const t = await tx.leaveType.update({ where: { id }, data: b });
      await audit(tx, p, 'leave_type.update', { name: t.name }); return pubType(t);
    });
  }

  @Get('leave/settings') @Allow('manager')
  getSettings(@Me() p: Principal) { return this.db.tenant(tid(p), (tx) => leaveSettings(tx)); }
  @Put('leave/settings') @Allow('admin')
  putSettings(@Me() p: Principal, @Body() body: unknown) {
    const b = parse(leaveSettingsSchema, body);
    return this.db.tenant(tid(p), async (tx) => {
      const cur = await leaveSettings(tx); const data = mergeLeaveSettings({ ...cur, ...b });
      await tx.leaveSetting.upsert({ where: { tenantId: p.tid! }, create: { tenantId: p.tid!, data: data as any, updatedBy: p.sub }, update: { data: data as any, updatedAt: new Date(), updatedBy: p.sub } });
      await audit(tx, p, 'leave.settings', { ...b }); return data;
    });
  }

  @Get('leave/requests') @Allow('manager')
  list(@Me() p: Principal, @Query('status') status = 'pending', @Query('month') month?: string, @Query('employeeId') employeeId?: string, @Query('typeId') typeId?: string, @Query('departmentId') departmentId?: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const emps = await this.scopeEmps(tx, p); const em = new Map(emps.map((e) => [e.id, e]));
      let ids = emps.map((e) => e.id);
      if (departmentId) ids = emps.filter((e) => e.departmentId === departmentId).map((e) => e.id);
      if (employeeId) { if (!em.has(employeeId)) throw new ForbiddenException(); ids = [employeeId]; }
      const where: any = { employeeId: { in: ids } };
      if (status === 'pending') where.status = 'pending'; else if (status === 'done') where.status = { in: ['approved', 'rejected', 'cancelled'] }; else if (status === 'approved') where.status = 'approved';
      if (month && /^\d{4}-\d{2}$/.test(month)) { const ds = monthDays(month); where.fromDate = { lte: ds[ds.length - 1] }; where.toDate = { gte: ds[0] }; }
      if (typeId) where.leaveTypeId = typeId;
      const [rows, types] = await Promise.all([tx.leaveRequest.findMany({ where, orderBy: status === 'pending' ? [{ fromDate: 'asc' }] : [{ fromDate: 'desc' }], take: 500 }), tx.leaveType.findMany()]);
      const tById = new Map(types.map((t) => [t.id, t]));
      // số dư phép năm hiện tại của người có đơn chờ (để người duyệt xem)
      const y = Number(today().slice(0, 4)); const s = await leaveSettings(tx);
      const bal = status === 'pending' && rows.length ? await balancesFor(tx, [...new Set(rows.map((r) => r.employeeId))].map((id) => em.get(id)!), y, s) : new Map();
      const locked = await lockedMonths(tx, rows.flatMap((r) => [r.fromDate.slice(0, 7), r.toDate.slice(0, 7)]));
      return rows.map((r) => ({ ...pubReq(r, em.get(r.employeeId), tById.get(r.leaveTypeId)), remaining: bal.get(r.employeeId)?.remaining ?? null, locked: locked.has(r.fromDate.slice(0, 7)) || locked.has(r.toDate.slice(0, 7)), self: r.employeeId === p.sub }));
    });
  }

  /** Quản lý/admin tạo đơn thay nhân viên (multipart giống me/leave, thêm employeeId, approve) */
  @Post('leave/requests') @Allow('manager')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_DOC_BYTES, files: 1 } }))
  createFor(@Me() p: Principal, @Body() body: any, @UploadedFile() file?: Express.Multer.File) {
    const raw = bodyOf(body); const a = parse(leaveRequestAdminSchema, raw);
    return this.createRequest(p, a.employeeId, raw, file, true, !!a.approve);
  }

  @Post('leave/review') @Allow('manager')
  review(@Me() p: Principal, @Body() body: unknown) {
    const b = parse(leaveReviewSchema, body);
    if (b.action === 'reject' && !b.reason) throw new BadRequestException('Cần ghi lý do từ chối');
    return this.db.tenant(tid(p), async (tx) => {
      const emps = await this.scopeEmps(tx, p); const em = new Map(emps.map((e) => [e.id, e]));
      const rows = await tx.leaveRequest.findMany({ where: { id: { in: b.ids } }, orderBy: { createdAt: 'asc' } });
      const types = new Map((await tx.leaveType.findMany()).map((t) => [t.id, t]));
      const done: string[] = []; const skipped: { id: string; reason: string }[] = [];
      for (const r of rows) {
        const e = em.get(r.employeeId);
        if (!e) { skipped.push({ id: r.id, reason: 'Ngoài phạm vi quản lý' }); continue; }
        if (r.employeeId === p.sub) { skipped.push({ id: r.id, reason: 'Không tự duyệt đơn của mình' }); continue; }
        if (r.status !== 'pending') { skipped.push({ id: r.id, reason: 'Đơn không còn chờ duyệt' }); continue; }
        const lk = await lockedMonths(tx, datesOf(r).map((d) => d.date.slice(0, 7)));
        if (lk.size) { skipped.push({ id: r.id, reason: 'Tháng đã chốt lương' }); continue; }
        if (b.action === 'approve') {
          const bal = types.get(r.leaveTypeId)?.usesBalance ? await this.yearCheck(tx, e, r) : null;
          if (bal) { skipped.push({ id: r.id, reason: bal }); continue; }
        }
        await tx.leaveRequest.update({ where: { id: r.id }, data: { status: b.action === 'approve' ? 'approved' : 'rejected', reviewedBy: p.sub, reviewedAt: new Date(), reviewReason: b.reason || null } });
        done.push(r.id);
        await audit(tx, p, 'leave.' + b.action, { employee: e.name, code: e.code, type: types.get(r.leaveTypeId)?.name, from: r.fromDate, to: r.toDate, days: r.days, reason: b.reason });
      }
      for (const id of b.ids) if (!rows.some((r) => r.id === id)) skipped.push({ id, reason: 'Không tìm thấy' });
      // gọi riêng lẻ với 1 đơn bị chặn → báo lỗi rõ ràng
      if (b.ids.length === 1 && skipped.length === 1) {
        const why = skipped[0].reason;
        if (why === 'Tháng đã chốt lương') throw new ConflictException('Tháng đã chốt lương — không thể duyệt/từ chối đơn này');
        if (why.startsWith('Không tự duyệt') || why.startsWith('Ngoài phạm vi')) throw new ForbiddenException(why);
        if (why === 'Không tìm thấy') throw new NotFoundException(why);
        throw new BadRequestException(why);
      }
      return { updated: done.length, skipped };
    });
  }
  /** Còn đủ phép năm cho đơn (đã tính chính đơn này là 'pending' trong số dư) */
  private async yearCheck(tx: Tx, e: EmpRow, r: any): Promise<string | null> {
    const s = await leaveSettings(tx); if (s.allowNegative) return null;
    for (const y of [...new Set(datesOf(r).map((d) => Number(d.date.slice(0, 4))))]) {
      const b = await balanceOf(tx, e, y, s);
      if (b.remaining < 0) return `Không đủ ngày phép năm ${y} (thiếu ${-b.remaining} ngày)`;
    }
    return null;
  }

  @Post('leave/requests/:id/cancel') @Allow('manager')
  cancelAny(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const r = await tx.leaveRequest.findUnique({ where: { id } }); if (!r) throw new NotFoundException();
      if (r.employeeId === p.sub) return this.doCancel(tx, p, r, false);
      await this.empInScope(tx, p, r.employeeId);
      return this.doCancel(tx, p, r, true);
    });
  }

  @Get('leave/requests/:id/file') @Allow('staff')
  file(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const t = tid(p);
    return this.db.tenant(t, async (tx) => {
      const r = await tx.leaveRequest.findUnique({ where: { id } });
      if (!r || !r.filePath) throw new NotFoundException('Không có file');
      if (r.employeeId !== p.sub) { if (p.role === 'staff') throw new ForbiddenException(); await this.empInScope(tx, p, r.employeeId); }
      const abs = path.join(LEAVE_DIR(), r.filePath);
      if (!abs.startsWith(path.join(LEAVE_DIR(), t) + path.sep)) throw new ForbiddenException();
      const buf = await fs.readFile(abs).catch(() => { throw new NotFoundException('File không còn trên máy chủ'); });
      res.setHeader('Content-Type', r.mime || 'application/octet-stream'); res.setHeader('Cache-Control', 'private, max-age=600'); res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buf);
    });
  }

  /** Lịch nghỉ tháng: ai nghỉ ngày nào (đơn đã duyệt + đang chờ) */
  @Get('leave/calendar') @Allow('manager')
  calendar(@Me() p: Principal, @Query('month') month: string, @Query('departmentId') departmentId?: string) {
    if (!/^\d{4}-\d{2}$/.test(month || '')) throw new BadRequestException('month=YYYY-MM');
    return this.db.tenant(tid(p), async (tx) => {
      const emps = (await this.scopeEmps(tx, p)).filter((e) => !departmentId || e.departmentId === departmentId); const em = new Map(emps.map((e) => [e.id, e]));
      const ds = monthDays(month);
      const [rows, types, hols] = await Promise.all([
        tx.leaveRequest.findMany({ where: { employeeId: { in: emps.map((e) => e.id) }, status: { in: ['approved', 'pending'] }, fromDate: { lte: ds[ds.length - 1] }, toDate: { gte: ds[0] } } }),
        tx.leaveType.findMany(), tx.holiday.findMany({ where: { date: { gte: ds[0], lte: ds[ds.length - 1] } } }),
      ]);
      const tById = new Map(types.map((t) => [t.id, t]));
      const days = ds.map((d) => ({ date: d, holiday: hols.find((h) => h.date === d)?.name ?? null, items: rows.flatMap((r) => datesOf(r).filter((x) => x.date === d).map(() => { const e = em.get(r.employeeId)!; const t = tById.get(r.leaveTypeId)!; return { requestId: r.id, status: r.status, part: r.part, employee: { id: e.id, code: e.code, name: e.name, color: e.color }, type: { name: t.name, cell: t.cell, color: t.color } }; })) }));
      return { month, days };
    });
  }

  @Get('leave/balances') @Allow('manager')
  balances(@Me() p: Principal, @Query('year') year?: string, @Query('departmentId') departmentId?: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const y = Number(year) || Number(today().slice(0, 4));
      const scope = await deptScope(tx, p);
      const emps = (await tx.employee.findMany({ where: { status: 'active', ...empWhere(scope), ...(departmentId ? { departmentId } : {}) }, select: EMP_SEL, orderBy: { code: 'asc' } })) as EmpRow[];
      const s = await leaveSettings(tx);
      const b = await balancesFor(tx, emps, y, s);
      return { year: y, settings: s, rows: emps.map((e) => ({ employee: { id: e.id, code: e.code, name: e.name, departmentId: e.departmentId, color: e.color, joinedAt: e.joinedAt, title: e.title }, balance: b.get(e.id) })) };
    });
  }

  @Post('leave/balances/:employeeId/adjust') @Allow('admin')
  adjust(@Me() p: Principal, @Param('employeeId', ParseUUIDPipe) employeeId: string, @Body() body: unknown) {
    const b = parse(leaveAdjustSchema, body);
    return this.db.tenant(tid(p), async (tx) => {
      const e = await this.empInScope(tx, p, employeeId);
      await tx.leaveAdjustment.create({ data: { tenantId: p.tid!, employeeId, year: b.year, days: b.days, reason: b.reason, createdBy: p.sub } });
      await audit(tx, p, 'leave.adjust', { employee: e.name, code: e.code, year: b.year, days: b.days, reason: b.reason });
      return balanceOf(tx, e, b.year);
    });
  }

  /** Tab "Nghỉ phép" trong hồ sơ nhân viên */
  @Get('leave/employees/:id') @Allow('manager')
  employeeLeave(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string, @Query('year') year?: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const e = await this.empInScope(tx, p, id); const y = Number(year) || Number(today().slice(0, 4));
      const [balance, reqs, adjs, types, exps] = await Promise.all([
        balanceOf(tx, e, y), tx.leaveRequest.findMany({ where: { employeeId: id }, orderBy: { fromDate: 'desc' }, take: 200 }),
        tx.leaveAdjustment.findMany({ where: { employeeId: id }, orderBy: { createdAt: 'desc' } }), tx.leaveType.findMany(),
        tx.attendanceExplanation.findMany({ where: { employeeId: id }, orderBy: { workDate: 'desc' }, take: 100 }),
      ]);
      const tById = new Map(types.map((t) => [t.id, t]));
      return { employee: { id: e.id, code: e.code, name: e.name, joinedAt: e.joinedAt }, year: y, balance, requests: reqs.map((r) => pubReq(r, undefined, tById.get(r.leaveTypeId))),
        adjustments: adjs.map((a) => ({ id: a.id, year: a.year, days: a.days, reason: a.reason, createdAt: a.createdAt })), explanations: exps.map((x) => pubExp(x)) };
    });
  }

  // ---------- giải trình ----------
  @Get('explanations') @Allow('manager')
  explanations(@Me() p: Principal, @Query('status') status = 'pending', @Query('month') month?: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const emps = await this.scopeEmps(tx, p); const em = new Map(emps.map((e) => [e.id, e]));
      const where: any = { employeeId: { in: emps.map((e) => e.id) } };
      if (status === 'pending') where.status = 'pending'; else if (status === 'done') where.status = { in: ['approved', 'rejected', 'cancelled'] };
      if (month && /^\d{4}-\d{2}$/.test(month)) where.workDate = { gte: month + '-01', lte: month + '-31' };
      const rows = await tx.attendanceExplanation.findMany({ where, orderBy: { workDate: status === 'pending' ? 'asc' : 'desc' }, take: 500 });
      // giờ chấm thực tế trong ngày để đối chiếu
      const punches = rows.length ? await tx.punch.findMany({ where: { employeeId: { in: [...new Set(rows.map((r) => r.employeeId))] }, workDate: { in: [...new Set(rows.map((r) => r.workDate))] }, status: { not: 'rejected' } }, orderBy: { at: 'asc' } }) : [];
      const hhmm = (d: Date) => new Date(d.getTime() + 7 * 3600e3).toISOString().slice(11, 16);
      return rows.map((r) => ({ ...pubExp(r, em.get(r.employeeId)), self: r.employeeId === p.sub,
        punches: punches.filter((x) => x.employeeId === r.employeeId && x.workDate === r.workDate).map((x) => ({ type: x.type, time: hhmm(x.at), source: x.source, status: x.status })) }));
    });
  }

  @Post('explanations/review') @Allow('manager')
  reviewExplanations(@Me() p: Principal, @Body() body: unknown) {
    const b = parse(leaveReviewSchema, body);
    if (b.action === 'reject' && !b.reason) throw new BadRequestException('Cần ghi lý do từ chối');
    return this.db.tenant(tid(p), async (tx) => {
      const emps = await this.scopeEmps(tx, p); const em = new Map(emps.map((e) => [e.id, e]));
      const rows = await tx.attendanceExplanation.findMany({ where: { id: { in: b.ids } } });
      const shifts = await tx.shift.findMany(); const sById = new Map(shifts.map((s) => [s.id, s]));
      const done: string[] = []; const skipped: { id: string; reason: string }[] = [];
      for (const x of rows) {
        const e = em.get(x.employeeId);
        if (!e) { skipped.push({ id: x.id, reason: 'Ngoài phạm vi quản lý' }); continue; }
        if (x.employeeId === p.sub) { skipped.push({ id: x.id, reason: 'Không tự duyệt giải trình của mình' }); continue; }
        if (x.status !== 'pending') { skipped.push({ id: x.id, reason: 'Không còn chờ duyệt' }); continue; }
        if ((await lockedMonths(tx, [x.workDate.slice(0, 7)])).size) { skipped.push({ id: x.id, reason: 'Tháng đã chốt lương' }); continue; }
        const punchIds = b.action === 'approve' ? await explanationPunches(tx, x, e, p.sub, sById) : [];
        await tx.attendanceExplanation.update({ where: { id: x.id }, data: { status: b.action === 'approve' ? 'approved' : 'rejected', reviewedBy: p.sub, reviewedAt: new Date(), reviewReason: b.reason || null, punchIds } });
        done.push(x.id);
        await audit(tx, p, 'explanation.' + b.action, { employee: e.name, code: e.code, date: x.workDate, type: x.type, punches: punchIds.length, reason: b.reason });
      }
      for (const id of b.ids) if (!rows.some((r) => r.id === id)) skipped.push({ id, reason: 'Không tìm thấy' });
      if (b.ids.length === 1 && skipped.length === 1) {
        const why = skipped[0].reason;
        if (why === 'Tháng đã chốt lương') throw new ConflictException('Tháng đã chốt lương — không thể duyệt giải trình này');
        if (why.startsWith('Không tự duyệt') || why.startsWith('Ngoài phạm vi')) throw new ForbiddenException(why);
        if (why === 'Không tìm thấy') throw new NotFoundException(why);
        throw new ConflictException(why);
      }
      return { updated: done.length, skipped };
    });
  }

  /** Tạo loại nghỉ mặc định (dùng cho công ty mới) */
  @Post('leave/types/defaults') @Allow('admin')
  defaults(@Me() p: Principal) { return this.db.tenant(tid(p), async (tx) => ({ created: await ensureLeaveTypes(tx, p.tid!) })); }
}

/** multipart gửi JSON trong field "data"; JSON thường thì dùng nguyên body */
function bodyOf(body: any) {
  if (body && typeof body.data === 'string') { try { return { ...JSON.parse(body.data) }; } catch { throw new BadRequestException('Dữ liệu sai'); } }
  return body;
}

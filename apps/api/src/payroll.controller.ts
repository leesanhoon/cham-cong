/* Tính lương: hồ sơ lương, phụ cấp, cài đặt, ngày lễ, bảng lương tháng (nháp → chốt → đã trả), xuất Excel.
   Toàn bộ là dữ liệu lương → CHỈ admin công ty. Duyệt tăng ca (không phải dữ liệu lương) ở overtime.controller.ts. */
import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import ExcelJS from 'exceljs';
import { adjustmentSchema, allowanceTypeSchema, DEFAULT_PAYROLL_SETTINGS, employeeAllowanceSchema, holidaySchema, localDate, mergeSettings, payrollRunSchema, payrollSettingsSchema, salaryProfileSchema, unlockSchema } from '@cc/shared';
import { PrismaService, Tx } from './prisma.service';
import { Allow, Me, parse, Principal, tid } from './common';
import { audit, diff } from './audit';
import { dateOf, recomputeRun, settingsFor, ymdOf } from './payroll.logic';

const norm = (s: unknown) => String(s ?? '').normalize('NFC').trim().toLowerCase();
function cellText(c: ExcelJS.CellValue): unknown {
  if (c && typeof c === 'object') { if ('text' in c) return (c as any).text; if ('result' in c) return (c as any).result; if ('richText' in c) return (c as any).richText.map((x: any) => x.text).join(''); }
  return c;
}
const toMoney = (v: unknown): number | null | undefined => {
  if (v == null || String(v).trim() === '') return undefined;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[.,\s đ]/g, ''));
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
};
const pubProfile = (x: any) => ({ id: x.id, employeeId: x.employeeId, effectiveFrom: ymdOf(x.effectiveFrom), payType: x.payType, baseSalary: x.baseSalary, hourlyRate: x.hourlyRate, insuranceSalary: x.insuranceSalary, insuranceMode: x.insuranceMode, note: x.note, createdAt: x.createdAt });
const pubAllow = (x: any) => ({ id: x.id, employeeId: x.employeeId, allowanceTypeId: x.allowanceTypeId, amount: x.amount, effectiveFrom: ymdOf(x.effectiveFrom), effectiveTo: ymdOf(x.effectiveTo), note: x.note });
const pubRun = (r: any) => ({ id: r.id, month: r.month, status: r.status, createdAt: r.createdAt, computedAt: r.computedAt, lockedAt: r.lockedAt, paidAt: r.paidAt, totals: r.totals });

export const DEFAULT_ALLOWANCE_TYPES = [
  { name: 'Phụ cấp ăn trưa', taxable: false, taxFreeCap: 730_000, insurance: false, prorate: true, lostIfLateOver: null, sortOrder: 1 },
  { name: 'Xăng xe', taxable: true, taxFreeCap: null, insurance: false, prorate: false, lostIfLateOver: null, sortOrder: 2 },
  { name: 'Điện thoại', taxable: true, taxFreeCap: null, insurance: false, prorate: false, lostIfLateOver: null, sortOrder: 3 },
  { name: 'Trách nhiệm', taxable: true, taxFreeCap: null, insurance: true, prorate: false, lostIfLateOver: null, sortOrder: 4 },
  { name: 'Chuyên cần', taxable: true, taxFreeCap: null, insurance: false, prorate: false, lostIfLateOver: 3, sortOrder: 5 },
];

@Controller()
@Allow('admin')
export class PayrollController {
  constructor(private db: PrismaService) {}

  private async emp(tx: Tx, id: string) {
    const e = await tx.employee.findUnique({ where: { id }, select: { id: true, name: true, code: true } });
    if (!e) throw new NotFoundException('Không tìm thấy nhân viên'); return e;
  }
  private async run(tx: Tx, id: string) { const r = await tx.payrollRun.findUnique({ where: { id } }); if (!r) throw new NotFoundException('Không tìm thấy bảng lương'); return r; }
  private draft(r: { status: string; month: string }) { if (r.status !== 'nhap') throw new ConflictException(`Bảng lương ${r.month} đã chốt — mở khoá trước khi sửa`); }

  // ================= CÀI ĐẶT =================
  @Get('payroll/settings')
  async getSettings(@Me() p: Principal, @Query('month') month?: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const m = month && /^\d{4}-\d{2}$/.test(month) ? month : localDate(new Date()).slice(0, 7);
      const [cur, history, types, holidays, branches] = await Promise.all([settingsFor(tx, m), tx.payrollSetting.findMany({ orderBy: { effectiveFrom: 'desc' } }), tx.allowanceType.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }), tx.holiday.findMany({ orderBy: { date: 'asc' } }), tx.branch.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, address: true, region: true } })]);
      return { month: m, current: cur.data, currentFrom: cur.effectiveFrom, defaults: DEFAULT_PAYROLL_SETTINGS, history: history.map((h) => ({ id: h.id, effectiveFrom: ymdOf(h.effectiveFrom), data: mergeSettings(h.data as any), updatedAt: h.updatedAt })), allowanceTypes: types, holidays, branches };
    });
  }
  @Post('payroll/settings')
  saveSettings(@Me() p: Principal, @Body() body: unknown) {
    const b = parse(payrollSettingsSchema, body);
    return this.db.tenant(tid(p), async (tx) => {
      const old = await tx.payrollSetting.findUnique({ where: { tenantId_effectiveFrom: { tenantId: p.tid!, effectiveFrom: dateOf(b.effectiveFrom) } } });
      const data = mergeSettings({ ...((old?.data as any) || {}), ...b.data });
      const r = await tx.payrollSetting.upsert({ where: { tenantId_effectiveFrom: { tenantId: p.tid!, effectiveFrom: dateOf(b.effectiveFrom) } }, create: { tenantId: p.tid!, effectiveFrom: dateOf(b.effectiveFrom), data: data as any, updatedBy: p.sub }, update: { data: data as any, updatedBy: p.sub, updatedAt: new Date() } });
      await audit(tx, p, 'payroll.settings', { effectiveFrom: b.effectiveFrom, changes: diff(mergeSettings(old?.data as any), data) });
      return { id: r.id, effectiveFrom: b.effectiveFrom, data };
    });
  }
  @Delete('payroll/settings/:id')
  delSettings(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(tid(p), async (tx) => { const o = await tx.payrollSetting.findUnique({ where: { id } }); if (!o) throw new NotFoundException(); await tx.payrollSetting.delete({ where: { id } }); await audit(tx, p, 'payroll.settings.delete', { effectiveFrom: ymdOf(o.effectiveFrom) }); return { ok: true }; });
  }

  @Post('allowance-types')
  createType(@Me() p: Principal, @Body() body: unknown) {
    const b = parse(allowanceTypeSchema, body);
    return this.db.tenant(tid(p), async (tx) => {
      if (await tx.allowanceType.findFirst({ where: { name: b.name } })) throw new ConflictException('Đã có loại phụ cấp này');
      const r = await tx.allowanceType.create({ data: { tenantId: p.tid!, ...b, taxFreeCap: b.taxFreeCap ?? null, lostIfLateOver: b.lostIfLateOver ?? null } });
      await audit(tx, p, 'allowance_type.create', { name: r.name }); return r;
    });
  }
  @Patch('allowance-types/:id')
  updateType(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(allowanceTypeSchema.partial(), body);
    return this.db.tenant(tid(p), async (tx) => {
      const o = await tx.allowanceType.findUnique({ where: { id } }); if (!o) throw new NotFoundException();
      const r = await tx.allowanceType.update({ where: { id }, data: b }); await audit(tx, p, 'allowance_type.update', { name: r.name, changes: diff(o, b) }); return r;
    });
  }
  @Delete('allowance-types/:id')
  delType(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const o = await tx.allowanceType.findUnique({ where: { id } }); if (!o) throw new NotFoundException();
      const used = await tx.employeeAllowance.count({ where: { allowanceTypeId: id } });
      if (used) { await tx.allowanceType.update({ where: { id }, data: { archived: true } }); await audit(tx, p, 'allowance_type.archive', { name: o.name, used }); return { ok: true, archived: true }; }
      await tx.allowanceType.delete({ where: { id } }); await audit(tx, p, 'allowance_type.delete', { name: o.name }); return { ok: true };
    });
  }

  @Post('holidays')
  createHoliday(@Me() p: Principal, @Body() body: unknown) {
    const b = parse(holidaySchema, body);
    return this.db.tenant(tid(p), async (tx) => {
      const r = await tx.holiday.upsert({ where: { tenantId_date: { tenantId: p.tid!, date: b.date } }, create: { tenantId: p.tid!, ...b }, update: b });
      await audit(tx, p, 'holiday.save', b); return r;
    });
  }
  @Delete('holidays/:id')
  delHoliday(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(tid(p), async (tx) => { const o = await tx.holiday.findUnique({ where: { id } }); if (!o) throw new NotFoundException(); await tx.holiday.delete({ where: { id } }); await audit(tx, p, 'holiday.delete', { date: o.date, name: o.name }); return { ok: true }; });
  }

  // ================= HỒ SƠ LƯƠNG NHÂN VIÊN =================
  @Get('employees/:id/salary')
  salary(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(tid(p), async (tx) => {
      await this.emp(tx, id);
      const [profiles, allowances, types] = await Promise.all([tx.salaryProfile.findMany({ where: { employeeId: id }, orderBy: { effectiveFrom: 'desc' } }), tx.employeeAllowance.findMany({ where: { employeeId: id }, orderBy: { effectiveFrom: 'desc' } }), tx.allowanceType.findMany({ orderBy: { sortOrder: 'asc' } })]);
      const today = localDate(new Date());
      const current = profiles.find((x) => ymdOf(x.effectiveFrom)! <= today) ?? null;
      return { current: current ? pubProfile(current) : null, profiles: profiles.map(pubProfile), allowances: allowances.map(pubAllow), allowanceTypes: types };
    });
  }
  @Post('employees/:id/salary-profiles')
  addProfile(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(salaryProfileSchema, body);
    return this.db.tenant(tid(p), async (tx) => {
      const e = await this.emp(tx, id);
      const data = { payType: b.payType, baseSalary: b.baseSalary, hourlyRate: b.hourlyRate, insuranceSalary: b.insuranceSalary ?? null, insuranceMode: b.insuranceMode, note: b.note };
      const old = await tx.salaryProfile.findUnique({ where: { employeeId_effectiveFrom: { employeeId: id, effectiveFrom: dateOf(b.effectiveFrom) } } });
      const r = old ? await tx.salaryProfile.update({ where: { id: old.id }, data }) : await tx.salaryProfile.create({ data: { tenantId: p.tid!, employeeId: id, effectiveFrom: dateOf(b.effectiveFrom), createdBy: p.sub, ...data } });
      await audit(tx, p, old ? 'salary.update' : 'salary.create', { employee: e.name, code: e.code, effectiveFrom: b.effectiveFrom, ...(old ? { changes: diff(pubProfile(old), pubProfile(r)) } : data) });
      return pubProfile(r);
    });
  }
  @Delete('salary-profiles/:id')
  delProfile(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const o = await tx.salaryProfile.findUnique({ where: { id } }); if (!o) throw new NotFoundException(); const e = await this.emp(tx, o.employeeId);
      await tx.salaryProfile.delete({ where: { id } }); await audit(tx, p, 'salary.delete', { employee: e.name, code: e.code, ...pubProfile(o) }); return { ok: true };
    });
  }
  @Post('employees/:id/allowances')
  addAllowance(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(employeeAllowanceSchema, body);
    return this.db.tenant(tid(p), async (tx) => {
      const e = await this.emp(tx, id); const t = await tx.allowanceType.findUnique({ where: { id: b.allowanceTypeId } }); if (!t) throw new BadRequestException('Loại phụ cấp không tồn tại');
      // đóng khoản đang chạy cùng loại (nếu có) trước ngày bắt đầu mới
      const open = await tx.employeeAllowance.findMany({ where: { employeeId: id, allowanceTypeId: t.id, effectiveTo: null, effectiveFrom: { lt: dateOf(b.effectiveFrom) } } });
      for (const o of open) { const end = new Date(dateOf(b.effectiveFrom).getTime() - 864e5); await tx.employeeAllowance.update({ where: { id: o.id }, data: { effectiveTo: end } }); }
      const r = await tx.employeeAllowance.create({ data: { tenantId: p.tid!, employeeId: id, allowanceTypeId: t.id, amount: b.amount, effectiveFrom: dateOf(b.effectiveFrom), effectiveTo: b.effectiveTo ? dateOf(b.effectiveTo) : null, note: b.note } });
      await audit(tx, p, 'allowance.create', { employee: e.name, code: e.code, type: t.name, amount: b.amount, effectiveFrom: b.effectiveFrom, closed: open.length });
      return pubAllow(r);
    });
  }
  @Patch('employee-allowances/:id')
  updAllowance(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.db.tenant(tid(p), async (tx) => {
      const o = await tx.employeeAllowance.findUnique({ where: { id } }); if (!o) throw new NotFoundException();
      const b = parse(employeeAllowanceSchema, { ...pubAllow(o), ...(body as object) }); const e = await this.emp(tx, o.employeeId);
      const r = await tx.employeeAllowance.update({ where: { id }, data: { amount: b.amount, effectiveFrom: dateOf(b.effectiveFrom), effectiveTo: b.effectiveTo ? dateOf(b.effectiveTo) : null, note: b.note } });
      await audit(tx, p, 'allowance.update', { employee: e.name, changes: diff(pubAllow(o), pubAllow(r)) }); return pubAllow(r);
    });
  }
  @Delete('employee-allowances/:id')
  delAllowance(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const o = await tx.employeeAllowance.findUnique({ where: { id } }); if (!o) throw new NotFoundException(); const e = await this.emp(tx, o.employeeId);
      await tx.employeeAllowance.delete({ where: { id } }); await audit(tx, p, 'allowance.delete', { employee: e.name, ...pubAllow(o) }); return { ok: true };
    });
  }

  // ---- Nhập lương hàng loạt từ Excel ----
  @Get('salary/import/template')
  async salaryTemplate(@Me() p: Principal, @Res() res: Response) {
    const [types, emps] = await this.db.tenant(tid(p), (tx) => Promise.all([tx.allowanceType.findMany({ where: { archived: false }, orderBy: { sortOrder: 'asc' } }), tx.employee.findMany({ where: { status: 'active' }, orderBy: { code: 'asc' }, select: { code: true, name: true } })]));
    const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Lương');
    ws.columns = ['Mã NV', 'Họ tên', 'Lương cơ bản', 'Lương đóng BH', 'Loại (tháng/giờ)', 'Lương giờ', ...types.map((t) => t.name)].map((h) => ({ header: h, width: h === 'Họ tên' ? 26 : 16 }));
    ws.getRow(1).font = { bold: true }; ws.views = [{ state: 'frozen', ySplit: 1 }];
    for (const e of emps.slice(0, 500)) ws.addRow([e.code, e.name, null, null, 'tháng']);
    const help = wb.addWorksheet('Hướng dẫn');
    for (const l of ['Ngày hiệu lực chọn khi nhập (mặc định ngày 1 tháng hiện tại).', 'Loại: "tháng" (lương tháng, cần Lương cơ bản) hoặc "giờ" (cần Lương giờ).', 'Lương đóng BH: để trống = tính theo lương cơ bản + phụ cấp tính BH.', 'Cột phụ cấp: số tiền/tháng; để trống = không đổi; 0 = ngừng phụ cấp đó.', 'Dòng có Lương cơ bản/Lương giờ trống sẽ bỏ qua phần hồ sơ lương (chỉ cập nhật phụ cấp nếu có).']) help.addRow([l]);
    help.getColumn(1).width = 100;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="mau-nhap-luong.xlsx"');
    await wb.xlsx.write(res); res.end();
  }

  @Post('salary/import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  async salaryImport(@Me() p: Principal, @UploadedFile() file: Express.Multer.File, @Query('dryRun') dryRun = '1', @Query('effectiveFrom') effectiveFrom?: string) {
    if (!file) throw new BadRequestException('Chưa chọn file');
    const eff = effectiveFrom && /^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom) ? effectiveFrom : localDate(new Date()).slice(0, 8) + '01';
    const wb = new ExcelJS.Workbook();
    try { await wb.xlsx.load(file.buffer as any); } catch { throw new BadRequestException('Không đọc được file, cần file .xlsx'); }
    const ws = wb.worksheets[0]; if (!ws) throw new BadRequestException('File trống');
    const header = (ws.getRow(1).values as ExcelJS.CellValue[]).map((v) => String(cellText(v) ?? '').trim());
    const idx = (h: string) => header.findIndex((x) => norm(x) === norm(h));
    if (idx('Mã NV') < 0) throw new BadRequestException('Thiếu cột: Mã NV');
    return this.db.tenant(tid(p), async (tx) => {
      const [types, emps] = await Promise.all([tx.allowanceType.findMany({ where: { archived: false } }), tx.employee.findMany({ select: { id: true, code: true, name: true } })]);
      const typeCols = types.map((t) => ({ t, i: idx(t.name) })).filter((x) => x.i >= 0);
      const rows: any[] = []; const seen = new Map<string, number>();
      ws.eachRow((r, n) => {
        if (n === 1) return; const get = (h: string) => { const i = idx(h); return i >= 0 ? cellText(r.getCell(i).value) : undefined; };
        const code = String(get('Mã NV') ?? '').trim(); if (!code && !r.values) return; if (!code) return;
        const err: string[] = []; const e = emps.find((x) => x.code === code); if (!e) err.push('Không có mã NV ' + code);
        if (seen.has(code)) err.push('Trùng mã với dòng ' + seen.get(code)); else seen.set(code, n);
        const loai = norm(get('Loại (tháng/giờ)') ?? get('Loại') ?? 'tháng'); const payType = /gi[oờ]/.test(loai) ? 'gio' : 'thang';
        const base = toMoney(get('Lương cơ bản')), ins = toMoney(get('Lương đóng BH')), hourly = toMoney(get('Lương giờ'));
        if (base === null) err.push('Lương cơ bản không hợp lệ'); if (ins === null) err.push('Lương đóng BH không hợp lệ'); if (hourly === null) err.push('Lương giờ không hợp lệ');
        const hasProfile = payType === 'thang' ? base != null && base > 0 : hourly != null && hourly > 0;
        if (payType === 'gio' && base && !hourly) err.push('Loại giờ cần Lương giờ');
        const allow: { typeId: string; name: string; amount: number }[] = [];
        for (const { t, i } of typeCols) { const v = toMoney(cellText(r.getCell(i).value)); if (v === null) err.push(t.name + ' không hợp lệ'); else if (v !== undefined) allow.push({ typeId: t.id, name: t.name, amount: v }); }
        if (!hasProfile && !allow.length && !err.length) return; // dòng trống
        rows.push({ row: n, code, name: e?.name ?? String(get('Họ tên') ?? ''), employeeId: e?.id, payType, baseSalary: base ?? 0, hourlyRate: hourly ?? 0, insuranceSalary: ins ?? null, hasProfile, allowances: allow, errors: err });
      });
      if (rows.length > 2000) throw new BadRequestException('Tối đa 2000 dòng mỗi lần');
      const valid = rows.filter((r) => !r.errors.length);
      const summary = { total: rows.length, valid: valid.length, invalid: rows.length - valid.length, effectiveFrom: eff };
      if (dryRun !== '0') return { summary, rows: rows.map(({ employeeId, ...r }) => r) };
      for (const r of valid) {
        if (r.hasProfile) {
          const data = { payType: r.payType, baseSalary: r.baseSalary, hourlyRate: r.hourlyRate, insuranceSalary: r.insuranceSalary };
          await tx.salaryProfile.upsert({ where: { employeeId_effectiveFrom: { employeeId: r.employeeId, effectiveFrom: dateOf(eff) } }, create: { tenantId: p.tid!, employeeId: r.employeeId, effectiveFrom: dateOf(eff), createdBy: p.sub, note: 'Nhập Excel', ...data }, update: data });
        }
        for (const a of r.allowances) {
          const open = await tx.employeeAllowance.findMany({ where: { employeeId: r.employeeId, allowanceTypeId: a.typeId, OR: [{ effectiveTo: null }, { effectiveTo: { gte: dateOf(eff) } }] } });
          for (const o of open) { if (ymdOf(o.effectiveFrom)! >= eff) await tx.employeeAllowance.delete({ where: { id: o.id } }); else await tx.employeeAllowance.update({ where: { id: o.id }, data: { effectiveTo: new Date(dateOf(eff).getTime() - 864e5) } }); }
          if (a.amount > 0) await tx.employeeAllowance.create({ data: { tenantId: p.tid!, employeeId: r.employeeId, allowanceTypeId: a.typeId, amount: a.amount, effectiveFrom: dateOf(eff), note: 'Nhập Excel' } });
        }
      }
      await audit(tx, p, 'salary.import', { file: file.originalname, ...summary });
      return { summary, saved: true };
    });
  }

  // ================= BẢNG LƯƠNG =================
  @Get('payroll/runs')
  runs(@Me() p: Principal) {
    return this.db.tenant(tid(p), async (tx) => (await tx.payrollRun.findMany({ orderBy: { month: 'desc' } })).map(pubRun));
  }

  /** Tạo bảng lương nháp cho tháng, hoặc tính lại nếu đã có và còn nháp */
  @Post('payroll/runs')
  create(@Me() p: Principal, @Body() body: unknown) {
    const b = parse(payrollRunSchema, body);
    return this.db.tenant(tid(p), async (tx) => {
      let r = await tx.payrollRun.findUnique({ where: { tenantId_month: { tenantId: p.tid!, month: b.month } } });
      const isNew = !r;
      if (r) this.draft(r); else r = await tx.payrollRun.create({ data: { tenantId: p.tid!, month: b.month, createdBy: p.sub } });
      const res = await this.recompute(tx, p, r.id, b.month);
      await audit(tx, p, isNew ? 'payroll.create' : 'payroll.recompute', { month: b.month, employees: res.count, skipped: res.skipped.length, net: (res.totals as any).thuc_nhan });
      return { ...pubRun(await this.run(tx, r.id)), skipped: res.skipped };
    });
  }
  @Post('payroll/runs/:id/recompute')
  recomputeRun(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const r = await this.run(tx, id); this.draft(r);
      const res = await this.recompute(tx, p, r.id, r.month);
      await audit(tx, p, 'payroll.recompute', { month: r.month, employees: res.count, net: (res.totals as any).thuc_nhan });
      return { ...pubRun(await this.run(tx, r.id)), skipped: res.skipped };
    });
  }

  private recompute(tx: Tx, p: Principal, runId: string, month: string) { return recomputeRun(tx, p.tid!, runId, month); }

  @Get('payroll/runs/:id')
  detail(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const r = await this.run(tx, id);
      const [items, adjs] = await Promise.all([tx.payrollItem.findMany({ where: { runId: id } }), tx.payrollAdjustment.findMany({ where: { runId: id }, orderBy: { createdAt: 'asc' } })]);
      const list = items.map((it) => { const s = it.snapshot as any; const { snapshot, ...cols } = it; return { ...cols, employee: s.employee, payType: s.profile?.payType, insurance: s.insurance, attendance: s.attendance, lines: s.result?.lines ?? [], adjustments: adjs.filter((a) => a.employeeId === it.employeeId) }; })
        .sort((a, b) => String(a.employee?.code).localeCompare(String(b.employee?.code)));
      return { ...pubRun(r), settings: r.settings, items: list };
    });
  }
  @Get('payroll/runs/:id/items/:employeeId')
  item(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string, @Param('employeeId', ParseUUIDPipe) employeeId: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const it = await tx.payrollItem.findUnique({ where: { runId_employeeId: { runId: id, employeeId } } }); if (!it) throw new NotFoundException();
      return { ...it, adjustments: await tx.payrollAdjustment.findMany({ where: { runId: id, employeeId } }) };
    });
  }

  @Post('payroll/runs/:id/adjustments')
  addAdj(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(adjustmentSchema, body);
    return this.db.tenant(tid(p), async (tx) => {
      const r = await this.run(tx, id); this.draft(r); const e = await this.emp(tx, b.employeeId);
      const a = await tx.payrollAdjustment.create({ data: { tenantId: p.tid!, runId: id, ...b, createdBy: p.sub } });
      await this.recompute(tx, p, id, r.month);
      await audit(tx, p, 'payroll.adjustment.create', { month: r.month, employee: e.name, code: e.code, type: b.type, amount: b.amount, taxable: b.taxable, note: b.note });
      return a;
    });
  }
  @Patch('payroll/adjustments/:id')
  updAdj(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.db.tenant(tid(p), async (tx) => {
      const o = await tx.payrollAdjustment.findUnique({ where: { id } }); if (!o) throw new NotFoundException();
      const r = await this.run(tx, o.runId); this.draft(r);
      const b = parse(adjustmentSchema, { employeeId: o.employeeId, type: o.type, amount: o.amount, taxable: o.taxable, note: o.note, ...(body as object) });
      const a = await tx.payrollAdjustment.update({ where: { id }, data: { type: b.type, amount: b.amount, taxable: b.taxable, note: b.note } });
      await this.recompute(tx, p, r.id, r.month);
      await audit(tx, p, 'payroll.adjustment.update', { month: r.month, changes: diff(o, a) }); return a;
    });
  }
  @Delete('payroll/adjustments/:id')
  delAdj(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const o = await tx.payrollAdjustment.findUnique({ where: { id } }); if (!o) throw new NotFoundException();
      const r = await this.run(tx, o.runId); this.draft(r);
      await tx.payrollAdjustment.delete({ where: { id } }); await this.recompute(tx, p, r.id, r.month);
      await audit(tx, p, 'payroll.adjustment.delete', { month: r.month, type: o.type, amount: o.amount, note: o.note }); return { ok: true };
    });
  }

  /** Chốt: tính lại lần cuối, lưu snapshot, từ đây không sửa được (409) */
  @Post('payroll/runs/:id/lock')
  lock(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const r = await this.run(tx, id); this.draft(r);
      const res = await this.recompute(tx, p, id, r.month);
      const u = await tx.payrollRun.update({ where: { id }, data: { status: 'chot', lockedBy: p.sub, lockedAt: new Date() } });
      await audit(tx, p, 'payroll.lock', { month: r.month, employees: res.count, net: (res.totals as any).thuc_nhan }); return pubRun(u);
    });
  }
  @Post('payroll/runs/:id/unlock')
  unlock(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(unlockSchema, body);
    return this.db.tenant(tid(p), async (tx) => {
      const r = await this.run(tx, id); if (r.status === 'nhap') throw new ConflictException('Bảng lương đang là nháp');
      const u = await tx.payrollRun.update({ where: { id }, data: { status: 'nhap', lockedBy: null, lockedAt: null, paidAt: null } });
      await audit(tx, p, 'payroll.unlock', { month: r.month, from: r.status, reason: b.reason }); return pubRun(u);
    });
  }
  @Post('payroll/runs/:id/mark-paid')
  paid(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const r = await this.run(tx, id); if (r.status !== 'chot') throw new ConflictException(r.status === 'nhap' ? 'Cần chốt bảng lương trước khi đánh dấu đã trả' : 'Đã đánh dấu trả rồi');
      const u = await tx.payrollRun.update({ where: { id }, data: { status: 'da_tra', paidAt: new Date() } });
      await audit(tx, p, 'payroll.paid', { month: r.month, net: (r.totals as any)?.thuc_nhan }); return pubRun(u);
    });
  }
  @Delete('payroll/runs/:id')
  delRun(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const r = await this.run(tx, id); this.draft(r);
      await tx.payrollRun.delete({ where: { id } }); await audit(tx, p, 'payroll.delete', { month: r.month }); return { ok: true };
    });
  }

  // ================= XUẤT EXCEL =================
  @Get('payroll/runs/:id/export/:kind')
  async export(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string, @Param('kind') kind: string, @Res() res: Response) {
    if (!['tong-hop', 'bao-hiem', 'thue', 'chuyen-khoan'].includes(kind)) throw new NotFoundException();
    const { r, items, tenant } = await this.db.tenant(tid(p), async (tx) => {
      const r = await this.run(tx, id); const items = await tx.payrollItem.findMany({ where: { runId: id } });
      await audit(tx, p, 'payroll.export', { month: r.month, kind });
      return { r, items: items.map((i) => ({ ...i, s: i.snapshot as any })).sort((a, b) => String(a.s.employee?.code).localeCompare(String(b.s.employee?.code))), tenant: await this.db.sys.tenant.findUnique({ where: { id: p.tid! } }) };
    });
    const [y, m] = r.month.split('-'); const mm = `${m}/${y}`;
    const wb = new ExcelJS.Workbook(); wb.creator = 'Chấm Công';
    const titles: Record<string, string> = { 'tong-hop': 'BẢNG LƯƠNG TỔNG HỢP', 'bao-hiem': 'BẢNG KÊ BẢO HIỂM BẮT BUỘC', thue: 'BẢNG KÊ THUẾ THU NHẬP CÁ NHÂN', 'chuyen-khoan': 'DANH SÁCH CHUYỂN KHOẢN LƯƠNG' };
    type Col = { h: string; w: number; money?: boolean; v: (x: any, i: number) => unknown; sum?: boolean };
    const cols: Record<string, Col[]> = {
      'tong-hop': [
        { h: 'STT', w: 5, v: (_x, i) => i + 1 }, { h: 'Mã NV', w: 10, v: (x) => x.s.employee.code }, { h: 'Họ tên', w: 26, v: (x) => x.s.employee.name }, { h: 'Phòng ban', w: 20, v: (x) => x.s.employee.department },
        { h: 'Loại lương', w: 10, v: (x) => (x.s.profile.payType === 'gio' ? 'Giờ' : 'Tháng') }, { h: 'Lương cơ bản / giờ', w: 14, money: true, v: (x) => (x.s.profile.payType === 'gio' ? x.s.profile.hourlyRate : x.s.profile.baseSalary) },
        { h: 'Công chuẩn', w: 9, v: (x) => x.congChuan }, { h: 'Công thực tế', w: 9, v: (x) => x.congThucTe }, { h: 'Lương theo công', w: 14, money: true, sum: true, v: (x) => x.luongTheoCong },
        { h: 'Phụ cấp', w: 12, money: true, sum: true, v: (x) => x.phuCap }, { h: 'Tăng ca', w: 12, money: true, sum: true, v: (x) => x.tangCa }, { h: 'Thưởng / truy lĩnh', w: 12, money: true, sum: true, v: (x) => x.thuong },
        { h: 'Tổng thu nhập', w: 14, money: true, sum: true, v: (x) => x.gross }, { h: 'BHXH (8%)', w: 12, money: true, sum: true, v: (x) => x.bhxh }, { h: 'BHYT (1,5%)', w: 12, money: true, sum: true, v: (x) => x.bhyt }, { h: 'BHTN (1%)', w: 12, money: true, sum: true, v: (x) => x.bhtn },
        { h: 'Thu nhập tính thuế', w: 14, money: true, sum: true, v: (x) => x.thuNhapTinhThue }, { h: 'Thuế TNCN', w: 12, money: true, sum: true, v: (x) => x.thueTncn }, { h: 'Khấu trừ khác', w: 12, money: true, sum: true, v: (x) => x.khauTruKhac }, { h: 'Tạm ứng', w: 12, money: true, sum: true, v: (x) => x.tamUng },
        { h: 'Thực nhận', w: 14, money: true, sum: true, v: (x) => x.thucNhan }, { h: 'BH công ty đóng', w: 14, money: true, sum: true, v: (x) => x.bhCty }, { h: 'Ký nhận', w: 12, v: () => '' },
      ],
      'bao-hiem': [
        { h: 'STT', w: 5, v: (_x, i) => i + 1 }, { h: 'Mã NV', w: 10, v: (x) => x.s.employee.code }, { h: 'Họ tên', w: 26, v: (x) => x.s.employee.name }, { h: 'Số sổ BHXH', w: 13, v: (x) => x.s.employee.siNumber || '' }, { h: 'Vùng', w: 6, v: (x) => x.s.employee.region },
        { h: 'Lương đóng BH', w: 14, money: true, sum: true, v: (x) => x.s.result.ins_base }, { h: 'NLĐ BHXH 8%', w: 13, money: true, sum: true, v: (x) => x.bhxh }, { h: 'NLĐ BHYT 1,5%', w: 13, money: true, sum: true, v: (x) => x.bhyt }, { h: 'NLĐ BHTN 1%', w: 13, money: true, sum: true, v: (x) => x.bhtn }, { h: 'NLĐ cộng', w: 13, money: true, sum: true, v: (x) => x.bhNld },
        { h: 'Cty BHXH 17,5%', w: 13, money: true, sum: true, v: (x) => x.s.result.bh_cty_detail.bhxh }, { h: 'Cty BHYT 3%', w: 13, money: true, sum: true, v: (x) => x.s.result.bh_cty_detail.bhyt }, { h: 'Cty BHTN 1%', w: 13, money: true, sum: true, v: (x) => x.s.result.bh_cty_detail.bhtn }, { h: 'Cty cộng', w: 13, money: true, sum: true, v: (x) => x.bhCty },
        { h: 'Tổng nộp', w: 14, money: true, sum: true, v: (x) => x.bhNld + x.bhCty }, { h: 'Ghi chú', w: 30, v: (x) => (x.s.insurance?.on ? '' : x.s.insurance?.why ?? 'Không đóng') },
      ],
      thue: [
        { h: 'STT', w: 5, v: (_x, i) => i + 1 }, { h: 'Mã NV', w: 10, v: (x) => x.s.employee.code }, { h: 'Họ tên', w: 26, v: (x) => x.s.employee.name }, { h: 'MST', w: 14, v: (x) => x.s.employee.taxCode || '' }, { h: 'CCCD', w: 14, v: (x) => x.s.employee.idNumber || '' },
        { h: 'Tổng thu nhập', w: 14, money: true, sum: true, v: (x) => x.gross }, { h: 'Thu nhập miễn thuế', w: 14, money: true, sum: true, v: (x) => x.s.result.mien_thue }, { h: 'Thu nhập chịu thuế', w: 14, money: true, sum: true, v: (x) => x.thuNhapChiuThue },
        { h: 'Giảm trừ bản thân', w: 14, money: true, sum: true, v: (x) => x.giamTruBanThan }, { h: 'Số NPT', w: 7, sum: true, v: (x) => x.soNpt }, { h: 'Giảm trừ NPT', w: 14, money: true, sum: true, v: (x) => x.giamTruNpt }, { h: 'BH bắt buộc', w: 13, money: true, sum: true, v: (x) => x.bhNld },
        { h: 'Thu nhập tính thuế', w: 14, money: true, sum: true, v: (x) => x.thuNhapTinhThue }, { h: 'Thuế TNCN đã khấu trừ', w: 14, money: true, sum: true, v: (x) => x.thueTncn },
      ],
      'chuyen-khoan': [
        { h: 'STT', w: 5, v: (_x, i) => i + 1 }, { h: 'Tên người nhận', w: 28, v: (x) => x.s.employee.bankHolder || x.s.employee.name }, { h: 'Số tài khoản', w: 18, v: (x) => x.s.employee.bankAccount || '' }, { h: 'Ngân hàng', w: 18, v: (x) => x.s.employee.bankName || '' },
        { h: 'Số tiền', w: 15, money: true, sum: true, v: (x) => Math.max(0, x.thucNhan) }, { h: 'Nội dung', w: 30, v: (x) => `Luong T${mm} ${x.s.employee.code}` },
      ],
    };
    const C = cols[kind];
    const ws = wb.addWorksheet(titles[kind].slice(0, 31), { views: [{ state: 'frozen', ySplit: 4, xSplit: kind === 'chuyen-khoan' ? 0 : 3 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    ws.addRow([tenant?.name ?? '']).font = { bold: true, size: 12 };
    ws.addRow([`${titles[kind]} THÁNG ${mm}`]).font = { bold: true, size: 14 };
    ws.addRow([`Trạng thái: ${{ nhap: 'Nháp (chưa chốt)', chot: 'Đã chốt', da_tra: 'Đã trả' }[r.status] ?? r.status} · Xuất lúc ${new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}`]).font = { italic: true, color: { argb: 'FF666666' } };
    const hr = ws.addRow(C.map((c) => c.h)); hr.font = { bold: true, color: { argb: 'FFFFFFFF' } }; hr.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; hr.height = 32;
    hr.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } }; c.border = { bottom: { style: 'thin' } }; });
    const rows = kind === 'chuyen-khoan' ? items.filter((x) => x.thucNhan > 0) : kind === 'bao-hiem' ? items.filter((x) => x.bhNld > 0 || x.bhCty > 0 || true) : items;
    rows.forEach((x, i) => ws.addRow(C.map((c) => c.v(x, i))));
    const first = 5, lastRow = 4 + rows.length;
    const tr = ws.addRow(C.map((c, i) => (i === 0 ? null : i === 1 || (i === 2 && kind !== 'chuyen-khoan') ? (i === (kind === 'chuyen-khoan' ? 1 : 2) ? 'TỔNG CỘNG' : null) : null)));
    tr.getCell(kind === 'chuyen-khoan' ? 2 : 3).value = 'TỔNG CỘNG';
    C.forEach((c, i) => { if (c.sum) { const L = ws.getColumn(i + 1).letter; const total = rows.reduce((t, x, k) => t + (Number(c.v(x, k)) || 0), 0); tr.getCell(i + 1).value = rows.length ? { formula: `SUM(${L}${first}:${L}${lastRow})`, result: total } : 0; } });
    tr.font = { bold: true }; tr.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF7E6' } }; c.border = { top: { style: 'thin' } }; });
    C.forEach((c, i) => { const col = ws.getColumn(i + 1); col.width = c.w; if (c.money) col.numFmt = '#,##0'; });
    if (kind === 'chuyen-khoan') { const miss = rows.filter((x) => !x.s.employee.bankAccount).length; if (miss) ws.addRow([`Lưu ý: ${miss} nhân viên chưa có số tài khoản.`]).font = { italic: true, color: { argb: 'FFB91C1C' } }; }
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${kind}-${tenant?.code ?? ''}-${r.month}.xlsx"`);
    await wb.xlsx.write(res); res.end();
  }

  // ================= PHIẾU LƯƠNG CỦA CHÍNH NHÂN VIÊN =================
  // Chỉ bảng lương đã chốt / đã trả; mã nhân viên lấy từ token (không nhận tham số) → không xem được của người khác.
  private async payslipGate(tx: Tx) {
    const { data } = await settingsFor(tx, localDate(new Date()).slice(0, 7));
    if (data.staffPayslips === false) throw new ForbiddenException({ message: 'Công ty chưa bật cho nhân viên xem phiếu lương trên app', code: 'PAYSLIPS_OFF' });
  }

  @Get('me/payslips') @Allow('staff')
  myPayslips(@Me() p: Principal) {
    if (p.kind !== 'emp') throw new NotFoundException();
    return this.db.tenant(tid(p), async (tx) => {
      await this.payslipGate(tx);
      const runs = await tx.payrollRun.findMany({ where: { status: { in: ['chot', 'da_tra'] } }, select: { id: true, month: true, status: true, paidAt: true, lockedAt: true }, orderBy: { month: 'desc' } });
      const items = runs.length ? await tx.payrollItem.findMany({ where: { employeeId: p.sub, runId: { in: runs.map((r) => r.id) } }, select: { runId: true, thucNhan: true, gross: true } }) : [];
      return runs.flatMap((r) => { const i = items.find((x) => x.runId === r.id); return i ? [{ runId: r.id, month: r.month, status: r.status, thucNhan: i.thucNhan, gross: i.gross, paidAt: r.paidAt, lockedAt: r.lockedAt }] : []; });
    });
  }

  @Get('me/payslips/:month') @Allow('staff')
  myPayslip(@Me() p: Principal, @Param('month') month: string) {
    if (p.kind !== 'emp' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new NotFoundException('Không có phiếu lương tháng này');
    return this.db.tenant(tid(p), async (tx) => {
      await this.payslipGate(tx);
      const r = await tx.payrollRun.findFirst({ where: { month, status: { in: ['chot', 'da_tra'] } } });
      const it = r && await tx.payrollItem.findUnique({ where: { runId_employeeId: { runId: r.id, employeeId: p.sub } } });
      if (!r || !it) throw new NotFoundException('Không có phiếu lương tháng này');
      const [adjs, tenant] = await Promise.all([tx.payrollAdjustment.findMany({ where: { runId: r.id, employeeId: p.sub }, orderBy: { createdAt: 'asc' } }), this.db.sys.tenant.findUnique({ where: { id: p.tid! }, select: { name: true, code: true } })]);
      return { ...payslipOf(it, r, adjs), company: tenant?.name ?? '' };
    });
  }
}

/** Phiếu lương 1 nhân viên từ dòng bảng lương (dùng cho app nhân viên). Số tài khoản chỉ hiện 4 số cuối. */
export function payslipOf(it: any, r: { id: string; month: string; status: string; lockedAt: Date | null; paidAt: Date | null }, adjs: any[]) {
  const s = (it.snapshot || {}) as any; const e = s.employee || {};
  const acc = e.bankAccount ? String(e.bankAccount).replace(/\s/g, '') : null;
  return {
    runId: r.id, month: r.month, status: r.status, lockedAt: r.lockedAt, paidAt: r.paidAt,
    employee: { code: e.code, name: e.name, title: e.title ?? '', department: e.department ?? '', branch: e.branch ?? '', bankName: e.bankName ?? null, bankAccount: acc ? '•••• ' + acc.slice(-4) : null },
    payType: s.profile?.payType ?? 'thang', insurance: s.insurance ?? null, attendance: s.attendance ?? null, dependents: (s.dependents || []).length,
    congChuan: it.congChuan, congThucTe: it.congThucTe, luongTheoCong: it.luongTheoCong, phuCap: it.phuCap, tangCa: it.tangCa, thuong: it.thuong, khauTruKhac: it.khauTruKhac, gross: it.gross,
    bhxh: it.bhxh, bhyt: it.bhyt, bhtn: it.bhtn, bhNld: it.bhNld, bhCty: it.bhCty, thuNhapChiuThue: it.thuNhapChiuThue, giamTruBanThan: it.giamTruBanThan, giamTruNpt: it.giamTruNpt, soNpt: it.soNpt,
    thuNhapTinhThue: it.thuNhapTinhThue, thueTncn: it.thueTncn, tamUng: it.tamUng, thucNhan: it.thucNhan,
    lines: s.result?.lines ?? [], adjustments: adjs.map((a) => ({ type: a.type, amount: a.amount, taxable: a.taxable, note: a.note })),
  };
}

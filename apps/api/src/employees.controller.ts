import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import ExcelJS from 'exceljs';
import { employeeHrSchema, employeeSchema, phoneVN } from '@cc/shared';
import { PrismaService, Tx } from './prisma.service';
import { Allow, Me, parse, Principal, tid } from './common';
import { audit, diff } from './audit';
import { deptScope, empWhere } from './scope';
import { colorFor, randomCode } from './util';

const PUBLIC_FIELDS = { id: true, code: true, name: true, gender: true, dob: true, phone: true, email: true, departmentId: true, branchId: true, title: true, joinedAt: true,
  status: true, role: true, appActivatedAt: true, defaultShiftId: true, daysOff: true, color: true, createdAt: true } as const;
export const COLS = ['Mã NV', 'Họ tên', 'Giới tính', 'Ngày sinh', 'SĐT', 'Email', 'Phòng ban', 'Chức vụ', 'Chi nhánh', 'Ngày vào làm', 'Ca mặc định'];
/** Cột hồ sơ thuế/BHXH/ngân hàng (chỉ admin; khi nhập Excel là cột tuỳ chọn) */
export const HR_COLS: [string, 'taxCode' | 'siNumber' | 'idNumber' | 'bankName' | 'bankAccount' | 'bankHolder'][] = [['MST', 'taxCode'], ['Số sổ BHXH', 'siNumber'], ['CCCD', 'idNumber'], ['Ngân hàng', 'bankName'], ['Số tài khoản', 'bankAccount'], ['Chủ tài khoản', 'bankHolder']];
const HR_FIELDS = { idNumber: true, taxCode: true, siNumber: true, bankName: true, bankAccount: true, bankHolder: true } as const;
/** Thân yêu cầu nhân viên = trường cơ bản + (admin) trường thuế/ngân hàng */
const empFull = employeeSchema.merge(employeeHrSchema);
const pad = (n: number) => String(n).padStart(2, '0');
const norm = (s: unknown) => String(s ?? '').normalize('NFC').trim().toLowerCase();
const vnDate = (d?: string | null) => (d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '');

function parseDate(v: unknown): string | null | undefined {
  if (v == null || v === '') return undefined;
  if (v instanceof Date) return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  if (typeof v === 'number') { const d = new Date(Math.round((v - 25569) * 864e5)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; }
  const s = String(v).trim(); let y: string, m: string, d: string; let r = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (r) [, d, m, y] = r; else { r = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (!r) return null; [, y, m, d] = r; }
  const dt = new Date(Date.UTC(+y, +m - 1, +d)); if (dt.getUTCFullYear() !== +y || dt.getUTCMonth() !== +m - 1 || dt.getUTCDate() !== +d) return null;
  return `${y}-${pad(+m)}-${pad(+d)}`;
}
function cellText(c: ExcelJS.CellValue): unknown {
  if (c && typeof c === 'object') { if ('text' in c) return (c as any).text; if ('result' in c) return (c as any).result; if ('richText' in c) return (c as any).richText.map((x: any) => x.text).join(''); }
  return c;
}

@Controller('employees')
@Allow('manager')
export class EmployeesController {
  constructor(private db: PrismaService) {}

  @Get()
  list(@Me() p: Principal, @Query('status') status?: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const scope = await deptScope(tx, p);
      return tx.employee.findMany({ where: { ...empWhere(scope), ...(status ? { status } : {}) }, orderBy: { code: 'asc' }, select: PUBLIC_FIELDS });
    });
  }

  @Get(':id')
  one(@Me() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const scope = await deptScope(tx, p);
      const e = await tx.employee.findFirst({ where: { id, ...empWhere(scope) }, select: { ...PUBLIC_FIELDS, ...(p.role === 'admin' ? { ...HR_FIELDS, activationCode: true } : {}) } });
      if (!e) throw new NotFoundException('Không tìm thấy nhân viên');
      return e;
    });
  }

  private async checkRefs(tx: Tx, b: { departmentId?: string; branchId?: string; defaultShiftId?: string | null }) {
    if (b.departmentId && !(await tx.department.findUnique({ where: { id: b.departmentId } }))) throw new BadRequestException('Phòng ban không tồn tại');
    if (b.branchId && !(await tx.branch.findUnique({ where: { id: b.branchId } }))) throw new BadRequestException('Chi nhánh không tồn tại');
    if (b.defaultShiftId && !(await tx.shift.findUnique({ where: { id: b.defaultShiftId } }))) throw new BadRequestException('Ca không tồn tại');
  }
  private async checkUnique(tx: Tx, code: string | undefined, phone: string | undefined, exceptId?: string) {
    if (code && (await tx.employee.findFirst({ where: { code, NOT: exceptId ? { id: exceptId } : undefined } }))) throw new ConflictException('Mã nhân viên ' + code + ' đã tồn tại');
    if (phone && (await tx.employee.findFirst({ where: { phone, NOT: exceptId ? { id: exceptId } : undefined } }))) throw new ConflictException('SĐT này đã thuộc nhân viên khác');
  }

  @Post() @Allow('admin')
  create(@Me() p: Principal, @Body() body: unknown) {
    const b = parse(empFull, body);
    return this.db.tenant(tid(p), async (tx) => {
      await this.checkRefs(tx, b); await this.checkUnique(tx, b.code, b.phone);
      const e = await tx.employee.create({ data: { tenantId: p.tid!, ...b, email: b.email || null, color: colorFor(b.code + b.name), activationCode: randomCode(6) }, select: { ...PUBLIC_FIELDS, ...HR_FIELDS, activationCode: true } });
      await audit(tx, p, 'employee.create', { name: e.name, code: e.code }); return e;
    });
  }

  @Patch(':id') @Allow('admin')
  update(@Me() p: Principal, @Param('id') id: string, @Body() body: unknown) {
    // Toàn bộ API này chỉ admin (guard @Allow('admin')); trường thuế/ngân hàng thêm 1 lớp kiểm tra cho chắc.
    if (p.role !== 'admin' && body && typeof body === 'object' && Object.keys(HR_FIELDS).some((k) => k in (body as object))) throw new ForbiddenException('Chỉ admin được sửa thông tin thuế / ngân hàng');
    const b = parse(empFull.partial(), body);
    return this.db.tenant(tid(p), async (tx) => {
      const o = await tx.employee.findUnique({ where: { id }, select: { ...PUBLIC_FIELDS, ...HR_FIELDS } }); if (!o) throw new NotFoundException();
      if (id === p.sub && ((b.role && b.role !== 'admin') || b.status === 'off')) throw new BadRequestException('Không thể tự hạ quyền hoặc tự cho nghỉ việc');
      await this.checkRefs(tx, b); await this.checkUnique(tx, b.code, b.phone, id);
      const e = await tx.employee.update({ where: { id }, data: { ...b, ...(b.email !== undefined ? { email: b.email || null } : {}) }, select: { ...PUBLIC_FIELDS, ...HR_FIELDS } });
      await audit(tx, p, 'employee.update', { name: e.name, code: e.code, changes: diff(o, b) }); return e;
    });
  }

  /** Cấp lại mã kích hoạt (nhân viên đổi máy / quên mật khẩu) */
  @Post(':id/reset-app') @Allow('admin')
  resetApp(@Me() p: Principal, @Param('id') id: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const code = randomCode(6);
      const e = await tx.employee.update({ where: { id }, data: { activationCode: code, passwordHash: null, appActivatedAt: null }, select: { name: true, code: true } }).catch(() => null);
      if (!e) throw new NotFoundException();
      await audit(tx, p, 'employee.reset_app', { name: e.name, code: e.code }); return { activationCode: code };
    });
  }

  /** Đặt mật khẩu web quản trị cho admin/quản lý */
  @Post(':id/web-password') @Allow('admin')
  webPassword(@Me() p: Principal, @Param('id') id: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const pw = randomCode(8, 'abcdefghjkmnpqrstuvwxyz23456789');
      const bcrypt = await import('bcryptjs');
      const o = await tx.employee.findUnique({ where: { id } }); if (!o) throw new NotFoundException();
      if (o.role === 'staff') throw new BadRequestException('Chỉ admin/quản lý mới đăng nhập web');
      await tx.employee.update({ where: { id }, data: { passwordHash: await bcrypt.hash(pw, 10) } });
      await audit(tx, p, 'employee.web_password', { name: o.name }); return { password: pw, login: o.phone };
    });
  }

  // ---------- Excel ----------
  @Get('export/xlsx')
  async exportXlsx(@Me() p: Principal, @Res() res: Response) {
    const data = await this.db.tenant(tid(p), async (tx) => {
      const scope = await deptScope(tx, p);
      return Promise.all([tx.employee.findMany({ where: empWhere(scope), orderBy: { code: 'asc' } }), tx.department.findMany(), tx.branch.findMany(), tx.shift.findMany()]);
    });
    const [emps, ds, bs, ss] = data; const hr = p.role === 'admin'; const dn = new Map(ds.map((d) => [d.id, d.name])), bn = new Map(bs.map((b) => [b.id, b.name])), sn = new Map(ss.map((s) => [s.id, s.code]));
    const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Nhân viên');
    ws.columns = [...COLS, 'Vai trò', 'Trạng thái', ...(hr ? HR_COLS.map((c) => c[0]) : [])].map((h) => ({ header: h, width: h === 'Họ tên' || h === 'Chủ tài khoản' ? 26 : 16 }));
    ws.getRow(1).font = { bold: true };
    for (const e of emps) ws.addRow([e.code, e.name, e.gender, vnDate(e.dob), e.phone, e.email || '', dn.get(e.departmentId), e.title, bn.get(e.branchId), vnDate(e.joinedAt), e.defaultShiftId ? sn.get(e.defaultShiftId) : '', { admin: 'Admin', manager: 'Quản lý', staff: 'Nhân viên' }[e.role], e.status === 'active' ? 'Đang làm' : 'Nghỉ việc', ...(hr ? HR_COLS.map(([, k]) => e[k] || '') : [])]);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="nhan-vien.xlsx"');
    await wb.xlsx.write(res); res.end();
  }

  @Get('import/template')
  async template(@Me() p: Principal, @Res() res: Response) {
    const [ds, bs, ss] = await this.db.tenant(tid(p), (tx) => Promise.all([tx.department.findMany(), tx.branch.findMany(), tx.shift.findMany({ where: { archived: false } })]));
    const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Nhân viên');
    ws.columns = [...COLS, ...HR_COLS.map((c) => c[0])].map((h) => ({ header: h, width: 18 })); ws.getRow(1).font = { bold: true };
    ws.addRow(['NV0001', 'Nguyễn Văn A', 'Nam', '25/12/1995', '0901234567', 'a.nguyen@congty.vn', ds[0]?.name, 'Nhân viên', bs[0]?.name, '01/12/2026', ss[0]?.code, '8123456789', '7912345678', '079095001234', 'Vietcombank', '1012345678', 'NGUYEN VAN A']);
    const help = wb.addWorksheet('Danh mục');
    help.addRow(['Phòng ban', 'Chi nhánh', 'Mã ca']); help.getRow(1).font = { bold: true };
    for (let i = 0; i < Math.max(ds.length, bs.length, ss.length); i++) help.addRow([ds[i]?.name ?? '', bs[i]?.name ?? '', ss[i] ? ss[i].code + ' (' + ss[i].name + ')' : '']);
    help.columns.forEach((c) => (c.width = 28));
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="mau-nhap-nhan-vien.xlsx"');
    await wb.xlsx.write(res); res.end();
  }

  /** dryRun=1: chỉ kiểm tra, trả lỗi từng dòng. dryRun=0: lưu các dòng hợp lệ. */
  @Post('import') @Allow('admin')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  async import(@Me() p: Principal, @UploadedFile() file: Express.Multer.File, @Query('dryRun') dryRun = '1') {
    if (!file) throw new BadRequestException('Chưa chọn file');
    const wb = new ExcelJS.Workbook();
    try { await wb.xlsx.load(file.buffer as any); } catch { throw new BadRequestException('Không đọc được file, cần file .xlsx'); }
    const ws = wb.worksheets[0]; if (!ws) throw new BadRequestException('File trống');
    const header = (ws.getRow(1).values as ExcelJS.CellValue[]).map((v) => String(cellText(v) ?? '').trim());
    const idx = (h: string) => header.findIndex((x) => norm(x) === norm(h));
    const miss = ['Mã NV', 'Họ tên', 'SĐT', 'Phòng ban'].filter((h) => idx(h) < 0);
    if (miss.length) throw new BadRequestException('Thiếu cột: ' + miss.join(', '));
    const raw: { row: number; v: Record<string, unknown> }[] = [];
    ws.eachRow((r, n) => { if (n === 1) return; const v: Record<string, unknown> = {}; [...COLS, ...HR_COLS.map((c) => c[0])].forEach((c) => { const i = idx(c); v[c] = i >= 0 ? cellText(r.getCell(i).value) : ''; });
      if (Object.values(v).some((x) => String(x ?? '').trim())) raw.push({ row: n, v }); });
    if (raw.length > 2000) throw new BadRequestException('Tối đa 2000 dòng mỗi lần');

    return this.db.tenant(tid(p), async (tx) => {
      const [ds, bs, ss, emps] = await Promise.all([tx.department.findMany(), tx.branch.findMany(), tx.shift.findMany({ where: { archived: false } }), tx.employee.findMany({ select: { id: true, code: true, phone: true } })]);
      const codes = new Map<string, number>(), phones = new Map<string, number>();
      const rows = raw.map(({ row, v }) => {
        const err: string[] = []; const code = String(v['Mã NV'] ?? '').trim(); const name = String(v['Họ tên'] ?? '').trim();
        const ph = phoneVN.safeParse(String(v['SĐT'] ?? '')); const phone = ph.success ? ph.data : String(v['SĐT'] ?? '');
        if (!code) err.push('Thiếu mã NV'); if (!name) err.push('Thiếu họ tên'); if (!ph.success) err.push('SĐT không hợp lệ');
        const dp = ds.find((d) => norm(d.name) === norm(v['Phòng ban'])); if (!dp) err.push('Không có phòng “' + (v['Phòng ban'] ?? '') + '”');
        const br = v['Chi nhánh'] ? bs.find((b) => norm(b.name) === norm(v['Chi nhánh'])) : bs[0]; if (!br) err.push('Không có chi nhánh “' + v['Chi nhánh'] + '”');
        const shCode = String(v['Ca mặc định'] ?? '').trim().split(/\s/)[0].toUpperCase(); const sh = shCode ? ss.find((s) => s.code === shCode) : undefined; if (shCode && !sh) err.push('Không có ca “' + shCode + '”');
        const dob = parseDate(v['Ngày sinh']); if (dob === null) err.push('Ngày sinh sai định dạng');
        const joined = parseDate(v['Ngày vào làm']); if (joined === null) err.push('Ngày vào làm sai định dạng');
        const email = String(v['Email'] ?? '').trim(); if (email && !/^\S+@\S+\.\S+$/.test(email)) err.push('Email sai');
        // cột thuế/ngân hàng: tuỳ chọn, ô trống = giữ nguyên
        const hrIn: Record<string, string> = {}; for (const [h, k] of HR_COLS) { const s = String(v[h] ?? '').trim(); if (s) hrIn[k] = s; }
        const hrP = employeeHrSchema.partial().safeParse(hrIn); if (!hrP.success) err.push(...hrP.error.issues.map((i) => i.message));
        const ex = emps.find((e) => e.code === code);
        if (ph.success && emps.some((e) => e.phone === phone && e.code !== code)) err.push('SĐT trùng nhân viên khác');
        if (code) { if (codes.has(code)) err.push('Trùng mã với dòng ' + codes.get(code)); else codes.set(code, row); }
        if (ph.success) { if (phones.has(phone)) err.push('Trùng SĐT với dòng ' + phones.get(phone)); else phones.set(phone, row); }
        return { row, code, name, phone, errors: err, action: ex ? 'update' : 'create', existingId: ex?.id,
          data: { code, name, phone, gender: /nữ|nu\b|^f/i.test(String(v['Giới tính'] ?? '')) ? 'Nữ' : 'Nam', email: email || null, departmentId: dp?.id, branchId: br?.id, title: String(v['Chức vụ'] ?? '').trim() || 'Nhân viên',
            ...(dob ? { dob } : {}), ...(joined ? { joinedAt: joined } : {}), ...(sh ? { defaultShiftId: sh.id } : {}), ...(hrP.success ? Object.fromEntries(Object.entries(hrP.data).filter(([, x]) => x)) : {}) } };
      });
      const valid = rows.filter((r) => !r.errors.length);
      const summary = { total: rows.length, valid: valid.length, invalid: rows.length - valid.length, create: valid.filter((r) => r.action === 'create').length, update: valid.filter((r) => r.action === 'update').length };
      if (dryRun !== '0') return { summary, rows: rows.map(({ data, existingId, ...r }) => ({ ...r, raw: raw.find((x) => x.row === r.row)!.v })) };
      for (const r of valid) {
        if (r.existingId) await tx.employee.update({ where: { id: r.existingId }, data: r.data as any });
        else await tx.employee.create({ data: { tenantId: p.tid!, ...(r.data as any), color: colorFor(r.code + r.name), activationCode: randomCode(6), defaultShiftId: (r.data as any).defaultShiftId ?? ss[0]?.id ?? null } });
      }
      await audit(tx, p, 'employee.import', { file: file.originalname, ...summary });
      return { summary, saved: true };
    });
  }
}

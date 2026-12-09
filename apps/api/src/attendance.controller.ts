import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import ExcelJS from 'exceljs';
import { promises as fs } from 'fs';
import * as path from 'path';
import { addDays, applyDayExtras, dayCell, LEAVE_CELL_LABEL, distanceM, localDate, localTime, minutesFromDate, monthDays, normBssid, punchSchema, reviewSchema, summarizeDay, toMin, fromMin, PunchLite } from '@cc/shared';
import { PrismaService, Tx } from './prisma.service';
import { Allow, Me, parse, Principal, tid } from './common';
import { audit } from './audit';
import { deptScope, empWhere } from './scope';
import { resolveWorkDay, shiftMap, ShiftRow } from './shifts.logic';
import { dayExtras } from './leave.logic';

export const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');
const MAX_OFFLINE_H = 72;

type PunchRow = { employeeId: string; workDate: string; type: string; at: Date; status: string };
const toLite = (p: PunchRow): PunchLite => ({ type: p.type as 'in' | 'out', minutes: minutesFromDate(p.workDate, p.at), status: p.status });
const nowInfo = () => { const n = new Date(); return { now: n, today: localDate(n) }; };

export async function summarize(tx: Tx, emps: { id: string; defaultShiftId: string | null; daysOff: number[] }[], dates: string[]) {
  const { now, today } = nowInfo();
  const [shifts, m, extras, punches] = await Promise.all([
    tx.shift.findMany(), shiftMap(tx, emps, dates), dayExtras(tx, emps.map((e) => e.id), dates[0], dates[dates.length - 1]),
    tx.punch.findMany({ where: { employeeId: { in: emps.map((e) => e.id) }, workDate: { gte: dates[0], lte: dates[dates.length - 1] } }, select: { employeeId: true, workDate: true, type: true, at: true, status: true } }),
  ]);
  const sById = new Map(shifts.map((s) => [s.id, s]));
  const byKey = new Map<string, PunchRow[]>(); for (const p of punches) { const k = p.employeeId + '|' + p.workDate; (byKey.get(k) || byKey.set(k, []).get(k)!).push(p); }
  const out = new Map<string, ReturnType<typeof summarizeDay> & { shiftId: string | null }>();
  for (const e of emps) for (const d of dates) {
    const k = e.id + '|' + d; const sid = m.get(k)!.shiftId; const s = sid ? sById.get(sid) ?? null : null;
    // nghỉ phép / giải trình trễ-sớm đã duyệt áp lên kết quả (lần chấm gốc giữ nguyên)
    out.set(k, { ...applyDayExtras(summarizeDay(s, (byKey.get(k) || []).map(toLite), d, today, minutesFromDate(d, now)), s, extras.get(k)), shiftId: sid });
  }
  return { out, sById };
}

@Controller()
export class AttendanceController {
  constructor(private db: PrismaService) {}

  // ================= APP NHÂN VIÊN =================
  /** Trang chủ app: ca hôm nay, các lần chấm, thông báo */
  @Get('me/today') @Allow('staff')
  today(@Me() p: Principal) {
    return this.db.tenant(tid(p), async (tx) => {
      const e = await tx.employee.findUnique({ where: { id: p.sub } }); if (!e) throw new NotFoundException();
      const { now, today } = nowInfo();
      const shifts = await tx.shift.findMany();
      const wd = await resolveWorkDay(tx, e, now, shifts as ShiftRow[]);
      const [branch, punches, pending, rejected] = await Promise.all([
        tx.branch.findUnique({ where: { id: e.branchId } }),
        tx.punch.findMany({ where: { employeeId: e.id, workDate: wd.workDate }, orderBy: { at: 'asc' } }),
        tx.punch.count({ where: { employeeId: e.id, status: 'pending' } }),
        tx.punch.findMany({ where: { employeeId: e.id, status: 'rejected', workDate: { gte: addDays(today, -7) } }, orderBy: { at: 'desc' }, take: 5 }),
      ]);
      const sum = summarizeDay(wd.shift, punches.map(toLite), wd.workDate, today, minutesFromDate(wd.workDate, now));
      const valid = punches.filter((x) => x.status !== 'rejected');
      return { serverTime: now.toISOString(), workDate: wd.workDate, shift: wd.shift, branch: branch && { id: branch.id, name: branch.name, lat: branch.lat, lng: branch.lng, radiusM: branch.radiusM },
        next: valid.some((x) => x.type === 'in') ? (valid.some((x) => x.type === 'out') ? 'done' : 'out') : 'in',
        summary: sum, punches: punches.map(pubPunch), pending, rejected: rejected.map(pubPunch) };
    });
  }

  /** Chấm công. multipart: field "data" (JSON) + file "photo" (jpeg, bắt buộc). */
  @Post('me/punch') @Allow('staff')
  @UseInterceptors(FileInterceptor('photo', { limits: { fileSize: 3 * 1024 * 1024 } }))
  async punch(@Me() p: Principal, @UploadedFile() photo: Express.Multer.File, @Body('data') data: string) {
    let body: unknown; try { body = JSON.parse(data || '{}'); } catch { throw new BadRequestException('Dữ liệu sai'); }
    const b = parse(punchSchema, body);
    if (!photo || !/^image\/(jpeg|png|webp)$/.test(photo.mimetype)) throw new BadRequestException('Cần ảnh chụp xác nhận');
    if (b.mocked) {
      await this.db.tenant(tid(p), (tx) => audit(tx, p, 'punch.blocked_mock', { lat: b.lat, lng: b.lng }));
      throw new ForbiddenException('Phát hiện ứng dụng giả vị trí. Tắt nó rồi thử lại.');
    }
    const received = new Date();
    // Giờ chấm = giờ máy chủ. Chỉ khi gửi chậm (mất mạng) mới dùng giờ bấm trên máy, có giới hạn.
    let at = received;
    if (b.offline && b.clientAt) {
      const c = new Date(b.clientAt);
      if (c.getTime() > received.getTime() + 2 * 60000) throw new BadRequestException('Giờ trên máy không hợp lệ');
      if (received.getTime() - c.getTime() > MAX_OFFLINE_H * 3600000) throw new BadRequestException('Lần chấm lưu tạm quá ' + MAX_OFFLINE_H + ' giờ, không nhận');
      at = c;
    }
    return this.db.tenant(tid(p), async (tx) => {
      const e = await tx.employee.findUnique({ where: { id: p.sub } }); if (!e) throw new NotFoundException();
      const branch = await tx.branch.findUnique({ where: { id: e.branchId } }); if (!branch) throw new BadRequestException('Chưa gán chi nhánh');
      const shifts = await tx.shift.findMany();
      const wd = await resolveWorkDay(tx, e, at, shifts as ShiftRow[]);
      // chống bấm 2 lần liên tiếp
      const last = await tx.punch.findFirst({ where: { employeeId: e.id, type: b.type, status: { not: 'rejected' } }, orderBy: { at: 'desc' } });
      if (last && Math.abs(at.getTime() - last.at.getTime()) < 60000) throw new BadRequestException('Bạn vừa chấm công rồi');
      const dist = b.lat != null && b.lng != null ? distanceM(b.lat, b.lng, branch.lat, branch.lng) : null;
      const wifiList = (branch.wifi as { ssid: string; bssid: string }[]) || [];
      const bssid = normBssid(b.wifiBssid);
      const wifiOk = !!bssid && wifiList.some((w) => w.bssid && normBssid(w.bssid) === bssid);
      // Sai số GPS lớn thì nới thêm tối đa 50 m
      const gpsOk = dist != null && dist <= branch.radiusM + Math.min(50, Math.max(0, (b.accuracy ?? 0) - 20));
      const method = gpsOk ? 'gps' : wifiOk ? 'wifi' : 'none';
      const inZone = gpsOk || wifiOk;
      if (!inZone && !b.note) throw new BadRequestException({ message: 'Bạn đang ở ngoài công ty, cần ghi lý do', code: 'NEED_REASON', distance: dist });
      const status = inZone && wd.shift ? 'ok' : 'pending';
      const created = await tx.punch.create({ data: { tenantId: p.tid!, employeeId: e.id, workDate: wd.workDate, type: b.type, at, receivedAt: received, shiftId: wd.shift?.id ?? null, branchId: branch.id,
        lat: b.lat ?? null, lng: b.lng ?? null, accuracy: b.accuracy ?? null, distanceM: dist, wifiSsid: b.wifiSsid ?? null, wifiBssid: bssid || null, method, status,
        note: b.note || (wd.shift ? '' : 'Chấm công ngoài lịch'), offline: b.offline } });
      const rel = path.join(p.tid!, wd.workDate.slice(0, 7), created.id + '.jpg');
      await fs.mkdir(path.join(DATA_DIR, 'photos', path.dirname(rel)), { recursive: true });
      await fs.writeFile(path.join(DATA_DIR, 'photos', rel), photo.buffer);
      const r = await tx.punch.update({ where: { id: created.id }, data: { photoPath: rel } });
      let msg = '';
      if (wd.shift) {
        const st = toMin(wd.shift.start); let en = toMin(wd.shift.end); if (wd.shift.overnight) en += 1440;
        const m = minutesFromDate(wd.workDate, at);
        if (b.type === 'in') msg = m - st > wd.shift.graceMin ? `Bạn trễ ${m - st} phút so với ca ${wd.shift.start}` : m < st - 60 ? `Sớm hơn giờ vào ca (${wd.shift.start})` : 'Đúng giờ';
        else msg = en - m > wd.shift.graceMin ? `Về sớm ${en - m} phút so với ca ${wd.shift.end}` : 'Hết ca, nghỉ ngơi nhé!';
      }
      return { punch: pubPunch(r), message: msg, inZone, distance: dist, wifiMatched: wifiOk };
    });
  }

  @Get('me/schedule') @Allow('staff')
  mySchedule(@Me() p: Principal, @Query('from') from: string, @Query('days') days = '14') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from || '')) throw new BadRequestException('from=YYYY-MM-DD');
    return this.db.tenant(tid(p), async (tx) => {
      const e = await tx.employee.findUnique({ where: { id: p.sub } }); if (!e) throw new NotFoundException();
      const dates = Array.from({ length: Math.min(42, Number(days) || 14) }, (_, i) => addDays(from, i));
      const [m, shifts] = await Promise.all([shiftMap(tx, [e], dates), tx.shift.findMany()]);
      const sById = new Map(shifts.map((s) => [s.id, s]));
      return dates.map((d) => { const sid = m.get(e.id + '|' + d)!.shiftId; return { date: d, shift: sid ? sById.get(sid) : null }; });
    });
  }

  @Get('me/month') @Allow('staff')
  myMonth(@Me() p: Principal, @Query('month') month: string) {
    if (!/^\d{4}-\d{2}$/.test(month || '')) throw new BadRequestException('month=YYYY-MM');
    return this.db.tenant(tid(p), async (tx) => {
      const e = await tx.employee.findUnique({ where: { id: p.sub } }); if (!e) throw new NotFoundException();
      const dates = monthDays(month);
      const { out } = await summarize(tx, [e], dates);
      const punches = await tx.punch.findMany({ where: { employeeId: e.id, workDate: { gte: dates[0], lte: dates[dates.length - 1] } }, orderBy: { at: 'desc' } });
      const days = dates.map((d) => ({ date: d, ...out.get(e.id + '|' + d)! }));
      return { days, totals: totals(days), punches: punches.map(pubPunch) };
    });
  }

  // ================= QUẢN TRỊ =================
  @Get('dashboard') @Allow('manager')
  dashboard(@Me() p: Principal) {
    return this.db.tenant(tid(p), async (tx) => {
      const scope = await deptScope(tx, p); const { today } = nowInfo();
      const emps = await tx.employee.findMany({ where: { status: 'active', ...empWhere(scope) }, select: { id: true, code: true, name: true, departmentId: true, defaultShiftId: true, daysOff: true, color: true, title: true } });
      const dates = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
      const { out, sById } = await summarize(tx, emps, dates);
      const t = emps.map((e) => ({ e, s: out.get(e.id + '|' + today)! }));
      const count = (f: (s: any) => boolean) => t.filter((x) => f(x.s)).length;
      const ids = emps.map((e) => e.id);
      const [pending, latest, leavePending, explainPending] = await Promise.all([
        tx.punch.count({ where: { status: 'pending', employeeId: { in: ids } } }),
        tx.punch.findMany({ where: { workDate: today, employeeId: { in: ids } }, orderBy: { at: 'desc' }, take: 10 }),
        tx.leaveRequest.count({ where: { status: 'pending', employeeId: { in: ids } } }),
        tx.attendanceExplanation.count({ where: { status: 'pending', employeeId: { in: ids } } }),
      ]);
      return {
        today, employees: emps.length,
        scheduled: count((s) => s.shiftId != null), onTime: count((s) => s.shiftId != null && s.inMin != null && !s.late && s.code !== 'pending'), late: count((s) => s.late > 0),
        onLeave: t.filter((x) => x.s.leave).map((x) => ({ id: x.e.id, name: x.e.name, code: x.e.code, color: x.e.color, departmentId: x.e.departmentId, leave: x.s.leave })),
        leavePending, explainPending,
        notYet: t.filter((x) => !x.s.leave).filter((x) => x.s.code === 'absent' || (x.s.code === 'notyet' && x.s.shiftId != null && minutesFromDate(today, new Date()) >= toMin(sById.get(x.s.shiftId)!.start) + sById.get(x.s.shiftId)!.graceMin)).map((x) => ({ id: x.e.id, name: x.e.name, code: x.e.code, color: x.e.color, departmentId: x.e.departmentId, shift: x.s.shiftId ? sById.get(x.s.shiftId) : null })),
        pending,
        week: dates.map((d) => { let on = 0, tot = 0; for (const e of emps) { const s = out.get(e.id + '|' + d)!; if (!s.shiftId || s.code === 'future') continue; tot++; if (s.inMin != null) on++; } return { date: d, on, total: tot }; }),
        latest: latest.map((x) => ({ ...pubPunch(x), employee: emps.find((e) => e.id === x.employeeId) })),
      };
    });
  }

  @Get('punches') @Allow('manager')
  punches(@Me() p: Principal, @Query('status') status = 'pending', @Query('employeeId') employeeId?: string, @Query('date') date?: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const scope = await deptScope(tx, p);
      const emps = await tx.employee.findMany({ where: empWhere(scope), select: { id: true, code: true, name: true, departmentId: true, color: true } });
      const ids = emps.map((e) => e.id);
      if (employeeId && !ids.includes(employeeId)) throw new ForbiddenException();
      const where: any = { employeeId: employeeId ? employeeId : { in: ids } };
      if (date) where.workDate = date;
      if (status === 'pending') where.status = 'pending'; else if (status === 'done') where.status = { in: ['approved', 'rejected'] };
      const rows = await tx.punch.findMany({ where, orderBy: { at: 'desc' }, take: 200 });
      const em = new Map(emps.map((e) => [e.id, e]));
      return rows.map((r) => ({ ...pubPunch(r), employee: em.get(r.employeeId) }));
    });
  }

  @Post('punches/review') @Allow('manager')
  review(@Me() p: Principal, @Body() body: unknown) {
    const b = parse(reviewSchema, body);
    if (b.action === 'reject' && !b.reason) throw new BadRequestException('Cần ghi lý do từ chối');
    return this.db.tenant(tid(p), async (tx) => {
      const scope = await deptScope(tx, p);
      const rows = await tx.punch.findMany({ where: { id: { in: b.ids }, status: 'pending' } });
      const allowed = new Set((await tx.employee.findMany({ where: { id: { in: rows.map((r) => r.employeeId) }, ...empWhere(scope) }, select: { id: true } })).map((e) => e.id));
      const ok = rows.filter((r) => allowed.has(r.employeeId) && r.employeeId !== p.sub); // không tự duyệt cho mình
      await tx.punch.updateMany({ where: { id: { in: ok.map((r) => r.id) } }, data: { status: b.action === 'approve' ? 'approved' : 'rejected', reviewedBy: p.sub, reviewedAt: new Date(), reviewReason: b.reason || null } });
      await audit(tx, p, 'punch.' + b.action, { count: ok.length, reason: b.reason });
      return { updated: ok.length, skipped: b.ids.length - ok.length };
    });
  }

  /** Ảnh chấm công: kiểm quyền qua RLS (punch phải thuộc công ty của người xem) */
  @Get('punches/:id/photo') @Allow('staff')
  photo(@Me() p: Principal, @Param('id') id: string, @Res() res: Response) {
    return this.db.tenant(tid(p), async (tx) => {
      const r = await tx.punch.findUnique({ where: { id } });
      if (!r || !r.photoPath) throw new NotFoundException();
      if (p.role === 'staff' && r.employeeId !== p.sub) throw new ForbiddenException();
      if (p.role === 'manager') { const scope = await deptScope(tx, p); const e = await tx.employee.findFirst({ where: { id: r.employeeId, ...empWhere(scope) } }); if (!e) throw new ForbiddenException(); }
      const file = path.join(DATA_DIR, 'photos', r.photoPath);
      if (!file.startsWith(path.join(DATA_DIR, 'photos', p.tid!))) throw new ForbiddenException();
      res.setHeader('Cache-Control', 'private, max-age=3600'); res.type('jpeg'); res.send(await fs.readFile(file));
    });
  }

  @Get('timesheet') @Allow('manager')
  timesheet(@Me() p: Principal, @Query('month') month: string, @Query('departmentId') departmentId?: string) {
    if (!/^\d{4}-\d{2}$/.test(month || '')) throw new BadRequestException('month=YYYY-MM');
    return this.db.tenant(tid(p), (tx) => this.buildTimesheet(tx, p, month, departmentId));
  }

  private async buildTimesheet(tx: Tx, p: Principal, month: string, departmentId?: string) {
    const scope = await deptScope(tx, p);
    if (departmentId && scope && !scope.includes(departmentId)) throw new ForbiddenException();
    const emps = await tx.employee.findMany({ where: { status: 'active', ...empWhere(scope), ...(departmentId ? { departmentId } : {}) }, orderBy: { code: 'asc' }, select: { id: true, code: true, name: true, departmentId: true, defaultShiftId: true, daysOff: true } });
    const dates = monthDays(month);
    const { out, sById } = await summarize(tx, emps, dates);
    return { month, dates, shifts: [...sById.values()], employees: emps.map((e) => { const days = dates.map((d) => ({ date: d, ...out.get(e.id + '|' + d)! })); return { ...e, days, totals: totals(days) }; }) };
  }

  @Get('timesheet/day') @Allow('manager')
  day(@Me() p: Principal, @Query('employeeId') employeeId: string, @Query('date') date: string) {
    return this.db.tenant(tid(p), async (tx) => {
      const scope = await deptScope(tx, p);
      const e = await tx.employee.findFirst({ where: { id: employeeId, ...empWhere(scope) } }); if (!e) throw new NotFoundException();
      const { out, sById } = await summarize(tx, [e], [date]);
      const s = out.get(e.id + '|' + date)!;
      const punches = await tx.punch.findMany({ where: { employeeId, workDate: date }, orderBy: { at: 'asc' } });
      const branches = await tx.branch.findMany({ where: { id: { in: [...new Set(punches.map((x) => x.branchId))] } } });
      return { summary: s, shift: s.shiftId ? sById.get(s.shiftId) : null, punches: punches.map((x) => ({ ...pubPunch(x), branch: branches.find((b) => b.id === x.branchId) })) };
    });
  }

  @Get('timesheet/xlsx') @Allow('manager')
  async timesheetXlsx(@Me() p: Principal, @Query('month') month: string, @Query('departmentId') departmentId: string | undefined, @Res() res: Response) {
    if (!/^\d{4}-\d{2}$/.test(month || '')) throw new BadRequestException('month=YYYY-MM');
    const { ts, ds, raw, tenant, bs } = await this.db.tenant(tid(p), async (tx) => {
      const ts = await this.buildTimesheet(tx, p, month, departmentId || undefined);
      const ids = ts.employees.map((e) => e.id);
      const [ds, bs, raw] = await Promise.all([tx.department.findMany(), tx.branch.findMany(), tx.punch.findMany({ where: { employeeId: { in: ids }, workDate: { gte: ts.dates[0], lte: ts.dates[ts.dates.length - 1] } }, orderBy: [{ employeeId: 'asc' }, { at: 'asc' }] })]);
      const tenant = await this.db.sys.tenant.findUnique({ where: { id: p.tid! } });
      return { ts, ds, raw, tenant, bs };
    });
    const dn = new Map(ds.map((d) => [d.id, d.name])), bn = new Map(bs.map((b) => [b.id, b.name]));
    const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Bảng công', { views: [{ state: 'frozen', xSplit: 3, ySplit: 3 }] });
    ws.addRow([`BẢNG CHẤM CÔNG THÁNG ${month.slice(5)}/${month.slice(0, 4)} — ${tenant?.name ?? ''}`]).font = { bold: true, size: 14 };
    ws.addRow([]);
    const head = ['Mã NV', 'Họ tên', 'Phòng ban', ...ts.dates.map((d) => d.slice(8)), 'Ngày công', 'Nghỉ có lương', 'Nghỉ KL', 'Công tác', 'Số lần trễ', 'Phút trễ', 'Phút về sớm', 'Vắng', 'Thiếu chấm', 'Chờ duyệt'];
    const hr = ws.addRow(head); hr.font = { bold: true }; hr.alignment = { horizontal: 'center' };
    const fill = (c: string) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: c } }) as ExcelJS.Fill;
    for (const e of ts.employees) {
      const r = ws.addRow([e.code, e.name, dn.get(e.departmentId), ...e.days.map((d) => (!d.leave && d.code === 'ok' ? 'X' : dayCell(d))), e.totals.work, e.totals.leavePaid, e.totals.leaveUnpaid, e.totals.congTac, e.totals.lateCount, e.totals.lateMin, e.totals.earlyMin, e.totals.absent, e.totals.missing, e.totals.pending]);
      e.days.forEach((d, i) => { const c = r.getCell(4 + i); c.alignment = { horizontal: 'center' };
        if (d.leave) c.fill = fill(d.leave.paid || d.leave.countsAsWork ? 'FFDDF4EC' : 'FFF2F4F7'); else if (d.code === 'late') c.fill = fill('FFFFF1D6'); else if (d.code === 'absent') c.fill = fill('FFFDE2E2'); else if (d.code === 'pending') c.fill = fill('FFE0EBFF'); else if (d.code === 'noout' || d.code === 'noin') c.fill = fill('FFFFF7E6'); });
    }
    ws.getColumn(1).width = 10; ws.getColumn(2).width = 26; ws.getColumn(3).width = 22; ts.dates.forEach((_, i) => (ws.getColumn(4 + i).width = 4));
    const tc = 4 + ts.dates.length; for (let i = 0; i < 10; i++) ws.getColumn(tc + i).width = 10;
    hr.eachCell((c, n) => { if (n >= tc) c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; }); hr.height = 32;
    // Chú giải: mỗi ký hiệu 1 ô tô màu như trong bảng + diễn giải
    ws.addRow([]); ws.addRow(['Ký hiệu']).font = { bold: true };
    const legend: [string, string, string | null][] = [
      ['X', 'Đủ công', null], ['T', 'Đi trễ / về sớm', 'FFFFF1D6'], ['½', 'Thiếu 1 lần chấm (vào hoặc ra)', 'FFFFF7E6'], ['V', 'Vắng không phép', 'FFFDE2E2'], ['?', 'Chấm công chờ duyệt', 'FFE0EBFF'], ['+', 'Chấm ngoài lịch', null],
      ...Object.entries(LEAVE_CELL_LABEL).map(([k, v]) => [k, v + (k === 'CT' ? ' (tính công đi làm)' : ''), k === 'KL' || k === 'Ô' || k === 'TS' ? 'FFF2F4F7' : 'FFDDF4EC'] as [string, string, string]),
      ['½P', 'Nghỉ nửa ngày (½ + ký hiệu loại nghỉ; nửa còn lại tính theo giờ chấm)', 'FFDDF4EC'],
    ];
    for (const [k, label, color] of legend) {
      const lr = ws.addRow(['', k, label]); const c = lr.getCell(2); c.alignment = { horizontal: 'center' }; c.font = { bold: true }; if (color) c.fill = fill(color);
    }
    ws.addRow(['', '', 'Nghỉ có lương = phép năm + việc riêng có lương (tính vào công hưởng lương) · Nghỉ KL = không lương / ốm / thai sản (BHXH chi trả) · Công tác = ngày đi công tác (đã gồm trong Ngày công)']);
    const det = wb.addWorksheet('Chi tiết chấm');
    det.addRow(['Mã NV', 'Họ tên', 'Ngày công', 'Loại', 'Giờ', 'Ca', 'Chi nhánh', 'Khoảng cách (m)', 'Wifi', 'Cách xác nhận', 'Trạng thái', 'Ghi chú', 'Gửi chậm']).font = { bold: true };
    const em = new Map(ts.employees.map((e) => [e.id, e])); const sm = new Map(ts.shifts.map((s) => [s.id, s.code]));
    for (const x of raw) { const e = em.get(x.employeeId)!; det.addRow([e.code, e.name, x.workDate.split('-').reverse().join('/'), x.type === 'in' ? 'Vào' : 'Ra', localTime(x.at), x.shiftId ? sm.get(x.shiftId) : '', bn.get(x.branchId), x.distanceM, x.wifiSsid || '', { gps: 'GPS', wifi: 'Wifi công ty', none: 'Ngoài vùng' }[x.method], { ok: 'Hợp lệ', pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Từ chối' }[x.status], (x.source === 'giai_trinh' ? '[Giải trình] ' : '') + x.note, x.offline ? 'Có' : '']); }
    det.columns.forEach((c) => (c.width = 15));
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="bang-cong-${tenant?.code ?? ''}-${month}.xlsx"`);
    await wb.xlsx.write(res); res.end();
  }

  @Get('audit') @Allow('admin')
  auditLog(@Me() p: Principal, @Query('before') before?: string) {
    return this.db.tenant(tid(p), (tx) => tx.auditLog.findMany({ where: before ? { at: { lt: new Date(before) } } : {}, orderBy: { at: 'desc' }, take: 100 }));
  }
}

function totals(days: ReturnType<typeof summarizeDay>[]) {
  const t = { work: 0, lateCount: 0, lateMin: 0, earlyMin: 0, absent: 0, missing: 0, pending: 0, leavePaid: 0, leaveUnpaid: 0, congTac: 0 };
  for (const d of days) { t.work += d.work; t.leavePaid += d.leavePaid || 0; t.leaveUnpaid += d.leaveUnpaid || 0; if (d.leave?.countsAsWork) t.congTac += d.leave.part === 'full' ? 1 : 0.5; if (d.late) { t.lateCount++; t.lateMin += d.late; } t.earlyMin += d.early; if (d.code === 'absent') t.absent++; if (d.code === 'noout' || d.code === 'noin') t.missing++; if (d.code === 'pending') t.pending++; }
  return t;
}
export function pubPunch(x: any) {
  return { id: x.id, employeeId: x.employeeId, workDate: x.workDate, type: x.type, at: x.at, time: localTime(x.at), shiftId: x.shiftId, branchId: x.branchId, distanceM: x.distanceM, accuracy: x.accuracy,
    lat: x.lat, lng: x.lng, wifiSsid: x.wifiSsid, method: x.method, status: x.status, note: x.note, offline: x.offline, hasPhoto: !!x.photoPath, source: x.source ?? 'app', reviewReason: x.reviewReason, reviewedAt: x.reviewedAt };
}

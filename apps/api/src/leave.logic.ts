/* Nghỉ phép & giải trình: đếm ngày nghỉ, số dư phép, áp vào bảng công. */
import { ConflictException } from '@nestjs/common';
import { DayExtras, DEFAULT_LEAVE_TYPES, EXPLAIN_TYPE_LABEL, toMin, LeaveBalance, leaveBalance, LeaveDayUse, LeavePart, LeaveSettingsData, mergeLeaveSettings, shiftHours, addDays } from '@cc/shared';
import { Tx } from './prisma.service';
import { shiftMap } from './shifts.logic';

export const ymdNow = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);

export async function leaveSettings(tx: Tx): Promise<LeaveSettingsData> {
  const r = await tx.leaveSetting.findFirst();
  return mergeLeaveSettings(r?.data as any);
}

/** Tạo bảng loại nghỉ mặc định nếu công ty chưa có (idempotent theo key) */
export async function ensureLeaveTypes(tx: Tx, tenantId: string) {
  const have = new Set((await tx.leaveType.findMany({ select: { key: true } })).map((t) => t.key));
  let n = 0;
  for (const t of DEFAULT_LEAVE_TYPES) if (!have.has(t.key)) { await tx.leaveType.create({ data: { tenantId, ...t } }); n++; }
  return n;
}

/**
 * Các ngày tính nghỉ trong khoảng: chỉ ngày có ca (theo lịch xếp/ca mặc định), bỏ ngày nghỉ hằng tuần và ngày lễ.
 * Trọng số: ca ≤ 5 giờ = ½ công; nghỉ nửa buổi = ½ trọng số ngày đó.
 */
export async function leaveDates(tx: Tx, emp: { id: string; defaultShiftId: string | null; daysOff: number[] }, from: string, to: string, part: LeavePart) {
  const dates: string[] = []; for (let d = from; d <= to && dates.length < 400; d = addDays(d, 1)) dates.push(d);
  const [m, shifts, hols] = await Promise.all([shiftMap(tx, [emp], dates), tx.shift.findMany(), tx.holiday.findMany({ where: { date: { gte: from, lte: to } } })]);
  const sById = new Map(shifts.map((s) => [s.id, s])); const hol = new Set(hols.map((h) => h.date));
  const out: { date: string; w: number }[] = [];
  for (const d of dates) {
    const sid = m.get(emp.id + '|' + d)!.shiftId; const sh = sid ? sById.get(sid) : null;
    if (!sh || hol.has(d)) continue;
    const full = shiftHours(sh) <= 5 ? 0.5 : 1;
    out.push({ date: d, w: part === 'full' ? full : full / 2 });
  }
  return { dates: out, days: out.reduce((t, x) => t + x.w, 0) };
}

/** Tháng đã chốt lương (không được duyệt/huỷ đơn chạm vào) */
export async function lockedMonths(tx: Tx, months: string[]) {
  if (!months.length) return new Set<string>();
  return new Set((await tx.payrollRun.findMany({ where: { month: { in: [...new Set(months)] }, status: { not: 'nhap' } }, select: { month: true } })).map((r) => r.month));
}
export async function assertNotLocked(tx: Tx, dates: string[]) {
  const l = await lockedMonths(tx, dates.map((d) => d.slice(0, 7)));
  if (l.size) throw new ConflictException(`Tháng ${[...l].map((m) => m.slice(5) + '/' + m.slice(0, 4)).join(', ')} đã chốt lương — không thể thay đổi`);
}

type DateW = { date: string; w: number };
export const datesOf = (r: { dates: unknown }) => (Array.isArray(r.dates) ? (r.dates as DateW[]) : []);

/** Số dư phép năm của 1 nhân viên */
export async function balanceOf(tx: Tx, emp: { id: string; joinedAt: string | null }, year: number, s?: LeaveSettingsData, excludeId?: string): Promise<LeaveBalance> {
  s = s ?? (await leaveSettings(tx));
  const all = await balancesFor(tx, [emp], year, s, excludeId);
  return all.get(emp.id)!;
}
export async function balancesFor(tx: Tx, emps: { id: string; joinedAt: string | null }[], year: number, s: LeaveSettingsData, excludeId?: string) {
  const ids = emps.map((e) => e.id);
  const types = (await tx.leaveType.findMany({ where: { usesBalance: true }, select: { id: true } })).map((t) => t.id);
  const [reqs, adjs] = await Promise.all([
    tx.leaveRequest.findMany({ where: { employeeId: { in: ids }, leaveTypeId: { in: types }, status: { in: ['approved', 'pending'] }, toDate: { gte: `${year - 3}-01-01` }, fromDate: { lte: `${year}-12-31` } }, select: { id: true, employeeId: true, dates: true, status: true } }),
    tx.leaveAdjustment.findMany({ where: { employeeId: { in: ids }, year: { gte: year - 3, lte: year } }, select: { employeeId: true, year: true, days: true } }),
  ]);
  const today = ymdNow(); const asOf = today.startsWith(String(year)) ? today : today > `${year}` ? `${year}-12-31` : `${year}-01-01`;
  const res = new Map<string, LeaveBalance>();
  for (const e of emps) {
    const uses: LeaveDayUse[] = reqs.filter((r) => r.employeeId === e.id && r.id !== excludeId).flatMap((r) => datesOf(r).map((d) => ({ date: d.date, w: d.w, status: r.status as 'approved' | 'pending' })));
    res.set(e.id, leaveBalance({ joinedAt: e.joinedAt || null, year, asOf, settings: s, uses, adjustments: adjs.filter((a) => a.employeeId === e.id) }));
  }
  return res;
}

/** Nghỉ phép + giải trình trễ/sớm đã duyệt theo (nhân viên|ngày) — dùng cho bảng công / tính lương */
export async function dayExtras(tx: Tx, empIds: string[], first: string, last: string) {
  const res = new Map<string, DayExtras>();
  if (!empIds.length) return res;
  const [reqs, types, exps] = await Promise.all([
    tx.leaveRequest.findMany({ where: { employeeId: { in: empIds }, status: 'approved', fromDate: { lte: last }, toDate: { gte: first } }, select: { employeeId: true, leaveTypeId: true, part: true, dates: true } }),
    tx.leaveType.findMany(),
    tx.attendanceExplanation.findMany({ where: { employeeId: { in: empIds }, status: 'approved', type: 'tre_som', workDate: { gte: first, lte: last } }, select: { employeeId: true, workDate: true } }),
  ]);
  const tById = new Map(types.map((t) => [t.id, t]));
  for (const r of reqs) {
    const t = tById.get(r.leaveTypeId); if (!t) continue;
    for (const d of datesOf(r)) {
      if (d.date < first || d.date > last) continue;
      const k = r.employeeId + '|' + d.date; const x = res.get(k) ?? {};
      x.leave = { cell: t.cell, part: r.part as LeavePart, paid: t.paid, countsAsWork: t.countsAsWork, name: t.name };
      res.set(k, x);
    }
  }
  for (const e of exps) { const k = e.employeeId + '|' + e.workDate; const x = res.get(k) ?? {}; x.excuseLate = true; x.excuseEarly = true; res.set(k, x); }
  return res;
}

/**
 * Duyệt giải trình quên chấm / lỗi thiết bị: tạo lần chấm MỚI nguồn 'giai_trinh' (đã duyệt, không ảnh) theo giờ đề xuất.
 * Lần chấm gốc giữ nguyên. Giải trình trễ/sớm không tạo lần chấm (bảng công tự bỏ phút trễ/sớm).
 */
export async function explanationPunches(tx: Tx, x: { workDate: string; type: string; inTime: string | null; outTime: string | null; reason: string; tenantId: string },
  e: { id: string; defaultShiftId: string | null; daysOff: number[]; branchId: string }, reviewerId: string | null, sById: Map<string, { overnight: boolean; end: string }>) {
  const ids: string[] = [];
  if (x.type === 'tre_som') return ids;
  const sid = (await shiftMap(tx, [e], [x.workDate])).get(e.id + '|' + x.workDate)!.shiftId; const sh = sid ? sById.get(sid) : null;
  const mk = async (type: 'in' | 'out', hm: string) => {
    let at = new Date(`${x.workDate}T${hm}:00+07:00`);
    if (sh?.overnight && type === 'out' && toMin(hm) <= toMin(sh.end) + 60) at = new Date(at.getTime() + 864e5);   // ra ca qua đêm: sáng hôm sau
    const pr = await tx.punch.create({ data: { tenantId: x.tenantId, employeeId: e.id, workDate: x.workDate, type, at, receivedAt: new Date(), shiftId: sid, branchId: e.branchId, method: 'none', status: 'approved', source: 'giai_trinh',
      note: `${EXPLAIN_TYPE_LABEL[x.type as 'quen_vao']}: ${x.reason}`.slice(0, 500), reviewedBy: reviewerId, reviewedAt: new Date() } });
    ids.push(pr.id);
  };
  if (x.inTime && x.type !== 'quen_ra') await mk('in', x.inTime);
  if (x.outTime && x.type !== 'quen_vao') await mk('out', x.outTime);
  return ids;
}

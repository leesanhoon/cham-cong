/* Thu thập dữ liệu tính lương từ DB (chấm công, hồ sơ lương, phụ cấp, tăng ca, người phụ thuộc…) và tính bảng lương. */
import { addDays, computePay, mergeSettings, monthDays, otMinutesOfDay, otRateFor, PayInput, PayResult, PayrollSettingsData, shiftHours, workedHoursOfDay } from '@cc/shared';
import { Tx } from './prisma.service';
import { summarize } from './attendance.controller';

export const ymdOf = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
export const dateOf = (s: string) => new Date(s + 'T00:00:00Z');
export const monthRange = (month: string) => { const ds = monthDays(month); return { first: ds[0], last: ds[ds.length - 1], dates: ds }; };

/** Cài đặt có hiệu lực tại ngày cuối tháng (bản ghi effective_from lớn nhất ≤ ngày đó), gộp mặc định */
export async function settingsFor(tx: Tx, month: string): Promise<{ data: PayrollSettingsData; effectiveFrom: string | null }> {
  const { last } = monthRange(month);
  const r = await tx.payrollSetting.findFirst({ where: { effectiveFrom: { lte: dateOf(last) } }, orderBy: { effectiveFrom: 'desc' } });
  return { data: mergeSettings(r?.data as any), effectiveFrom: ymdOf(r?.effectiveFrom) };
}

type Emp = { id: string; code: string; name: string; departmentId: string; branchId: string; title: string; defaultShiftId: string | null; daysOff: number[]; taxCode: string | null; bankName: string | null; bankAccount: string | null; bankHolder: string | null; siNumber: string | null; idNumber: string | null; status: string };
export const EMP_SELECT = { id: true, code: true, name: true, departmentId: true, branchId: true, title: true, defaultShiftId: true, daysOff: true, taxCode: true, bankName: true, bankAccount: true, bankHolder: true, siNumber: true, idNumber: true, status: true } as const;

/** Phân tích chấm công từng ngày: công chuẩn, công thực tế, giờ làm, trễ, phút tăng ca phát hiện được */
export async function attendanceFacts(tx: Tx, emps: Emp[], month: string, s: PayrollSettingsData) {
  const { dates } = monthRange(month);
  const [{ out, sById }, hols] = await Promise.all([summarize(tx, emps, dates), tx.holiday.findMany({ where: { date: { gte: dates[0], lte: dates[dates.length - 1] } } })]);
  const holidays = new Set(hols.filter((h) => h.paid).map((h) => h.date));
  const res = new Map<string, { congChuan: number; congThucTe: number; workedHours: number; holidayHours: number; lateCount: number; lateMinutes: number; earlyMinutes: number; paidLeave: number; unpaidLeave: number; congTac: number; leaveHours: number; days: { date: string; code: string; work: number; scheduled: boolean; holiday: boolean; otMin: number; shift: string | null }[] }>();
  for (const e of emps) {
    const f = { congChuan: 0, congThucTe: 0, workedHours: 0, holidayHours: 0, lateCount: 0, lateMinutes: 0, earlyMinutes: 0, paidLeave: 0, unpaidLeave: 0, congTac: 0, leaveHours: 0, days: [] as any[] };
    for (const d of dates) {
      const sm = out.get(e.id + '|' + d)!; const sh = sm.shiftId ? sById.get(sm.shiftId) ?? null : null;
      const hol = holidays.has(d);
      let work = sm.work; let ot = 0;
      if (sh) {
        const full = shiftHours(sh) <= 5 ? 0.5 : 1;
        f.congChuan += full;
        if (hol) { // ngày lễ có ca: hưởng nguyên công; nếu vẫn đi làm thì cả ngày là tăng ca lễ
          if (sm.inMin != null && sm.outMin != null) ot = otMinutesOfDay(sh, sm.inMin, sm.outMin, s, true);
          work = full; f.holidayHours += shiftHours(sh);
        } else {
          f.workedHours += workedHoursOfDay(sh, sm.inMin, sm.outMin);
          ot = otMinutesOfDay(sh, sm.inMin, sm.outMin, s);
          if (sm.late) { f.lateCount++; f.lateMinutes += sm.late; }
          f.earlyMinutes += sm.early;
        }
        // nghỉ phép có lương (phép năm, việc riêng) tính vào công thực tế; không lương / ốm / thai sản thì không
        if (!hol && sm.leave) {
          const lw = sm.leave.part === 'full' ? full : full / 2;
          if (sm.leave.countsAsWork) { f.congTac += lw; f.workedHours += shiftHours(sh) * (lw / full); }
          else if (sm.leavePaid) { work += sm.leavePaid; f.paidLeave += sm.leavePaid; f.leaveHours += shiftHours(sh) * (sm.leavePaid / full); }
          else f.unpaidLeave += sm.leaveUnpaid || 0;
        }
        f.congThucTe += work;
      } else if (sm.inMin != null && sm.outMin != null) ot = otMinutesOfDay(null, sm.inMin, sm.outMin, s); // làm ngày không có ca
      f.days.push({ date: d, code: sm.code, work, scheduled: !!sh, holiday: hol, otMin: ot, shift: sh?.code ?? null });
    }
    f.workedHours = Math.round(f.workedHours * 100) / 100;
    res.set(e.id, f);
  }
  return { facts: res, holidays };
}

/** Bảo hiểm 'auto': không đóng khi HĐ hiện tại là thử việc, hoặc thời vụ < 1 tháng; nhân viên lương giờ chưa khai lương đóng BH cũng không đóng */
function insuranceOn(mode: string, payType: string, insSalary: number | null, contract: { type: string; startDate: Date; endDate: Date | null } | null) {
  if (mode === 'yes') return { on: true, why: 'Chọn đóng bảo hiểm' };
  if (mode === 'no') return { on: false, why: 'Chọn không đóng bảo hiểm' };
  if (contract?.type === 'thu_viec') return { on: false, why: 'Đang thử việc' };
  if (contract?.type === 'thoi_vu' && contract.endDate && contract.endDate.getTime() - contract.startDate.getTime() < 30 * 864e5) return { on: false, why: 'HĐ thời vụ dưới 1 tháng' };
  if (payType === 'gio' && insSalary == null) return { on: false, why: 'Lương giờ (bán thời gian), chưa khai lương đóng BH' };
  return { on: true, why: contract ? 'Theo hợp đồng lao động' : 'Mặc định đóng' };
}

export interface ComputedItem { emp: Emp; input: PayInput; result: PayResult; meta: Record<string, unknown> }

/** Tính lương cho toàn bộ nhân viên có hồ sơ lương hiệu lực trong tháng */
export async function computeMonth(tx: Tx, month: string, runId: string | null): Promise<{ items: ComputedItem[]; skipped: { code: string; name: string; reason: string }[]; settings: PayrollSettingsData; settingsFrom: string | null }> {
  const { first, last } = monthRange(month);
  const { data: s, effectiveFrom } = await settingsFor(tx, month);
  const emps = (await tx.employee.findMany({ where: { status: 'active' }, orderBy: { code: 'asc' }, select: EMP_SELECT })) as Emp[];
  const ids = emps.map((e) => e.id);
  const [profiles, allowances, types, ots, adjs, deps, contracts, branches, depts, attendance] = await Promise.all([
    tx.salaryProfile.findMany({ where: { employeeId: { in: ids }, effectiveFrom: { lte: dateOf(last) } }, orderBy: { effectiveFrom: 'desc' } }),
    tx.employeeAllowance.findMany({ where: { employeeId: { in: ids }, effectiveFrom: { lte: dateOf(last) }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: dateOf(first) } }] } }),
    tx.allowanceType.findMany(),
    tx.overtimeRequest.findMany({ where: { employeeId: { in: ids }, workDate: { gte: first, lte: last }, status: 'approved' } }),
    runId ? tx.payrollAdjustment.findMany({ where: { runId }, orderBy: { createdAt: 'asc' } }) : Promise.resolve([]),
    tx.dependent.findMany({ where: { employeeId: { in: ids }, fromMonth: { lte: month }, OR: [{ toMonth: null }, { toMonth: { gte: month } }] } }),
    tx.contract.findMany({ where: { employeeId: { in: ids }, startDate: { lte: dateOf(last) } }, orderBy: { startDate: 'desc' } }),
    tx.branch.findMany(), tx.department.findMany(),
    attendanceFacts(tx, emps, month, s),
  ]);
  const tById = new Map(types.map((t) => [t.id, t])); const bById = new Map(branches.map((b) => [b.id, b])); const dById = new Map(depts.map((d) => [d.id, d]));
  const items: ComputedItem[] = []; const skipped: { code: string; name: string; reason: string }[] = [];
  for (const e of emps) {
    const prof = profiles.find((x) => x.employeeId === e.id);
    if (!prof) { skipped.push({ code: e.code, name: e.name, reason: 'Chưa có hồ sơ lương' }); continue; }
    const f = attendance.facts.get(e.id)!;
    const contract = contracts.find((c) => c.employeeId === e.id) ?? null;
    const ins = insuranceOn(prof.insuranceMode, prof.payType, prof.insuranceSalary, contract);
    const br = bById.get(e.branchId);
    const myAllow = allowances.filter((a) => a.employeeId === e.id).map((a) => ({ a, t: tById.get(a.allowanceTypeId)! })).filter((x) => x.t && !x.t.archived).sort((x, y) => x.t.sortOrder - y.t.sortOrder);
    const input: PayInput = {
      payType: prof.payType as 'thang' | 'gio', baseSalary: prof.baseSalary, hourlyRate: prof.hourlyRate,
      congChuan: f.congChuan, congThucTe: f.congThucTe, workedHours: f.workedHours, paidHolidayHours: prof.payType === 'gio' ? f.holidayHours + f.leaveHours : 0,
      paidLeaveDays: f.paidLeave, unpaidLeaveDays: f.unpaidLeave, congTacDays: f.congTac,
      allowances: myAllow.map(({ a, t }) => ({ name: t.name, amount: a.amount, taxable: t.taxable, taxFreeCap: t.taxFreeCap, insurance: t.insurance, prorate: t.prorate, lostIfLateOver: t.lostIfLateOver })),
      ot: ots.filter((o) => o.employeeId === e.id).map((o) => { const day = f.days.find((d) => d.date === o.workDate); const r = otRateFor(o.workDate, !!day?.scheduled, attendance.holidays, s); return { date: o.workDate, minutes: o.minutesApproved ?? o.minutesRequested, ...r }; }),
      adjustments: adjs.filter((a) => a.employeeId === e.id).map((a) => ({ type: a.type as any, amount: a.amount, taxable: a.taxable, note: a.note })),
      insuranceSalary: prof.insuranceSalary, insuranceOn: ins.on, region: br?.region ?? 1,
      dependents: deps.filter((d) => d.employeeId === e.id).length, lateCount: f.lateCount, lateMinutes: f.lateMinutes,
    };
    const result = computePay(input, s);
    items.push({ emp: e, input, result, meta: {
      employee: { id: e.id, code: e.code, name: e.name, title: e.title, department: dById.get(e.departmentId)?.name ?? '', branch: br?.name ?? '', region: br?.region ?? 1,
        taxCode: e.taxCode, idNumber: e.idNumber, siNumber: e.siNumber, bankName: e.bankName, bankAccount: e.bankAccount, bankHolder: e.bankHolder },
      profile: { id: prof.id, effectiveFrom: ymdOf(prof.effectiveFrom), payType: prof.payType, baseSalary: prof.baseSalary, hourlyRate: prof.hourlyRate, insuranceSalary: prof.insuranceSalary, insuranceMode: prof.insuranceMode },
      insurance: ins, contract: contract ? { type: contract.type, startDate: ymdOf(contract.startDate), endDate: ymdOf(contract.endDate) } : null,
      dependents: deps.filter((d) => d.employeeId === e.id).map((d) => ({ name: d.name, relation: d.relation, fromMonth: d.fromMonth, toMonth: d.toMonth })),
      attendance: { congChuan: f.congChuan, congThucTe: f.congThucTe, workedHours: f.workedHours, holidayHours: f.holidayHours, lateCount: f.lateCount, lateMinutes: f.lateMinutes, earlyMinutes: f.earlyMinutes, paidLeave: f.paidLeave, unpaidLeave: f.unpaidLeave, congTac: f.congTac },
      settingsFrom: effectiveFrom,
    } });
  }
  return { items, skipped, settings: s, settingsFrom: effectiveFrom };
}

export const TOTAL_KEYS = ['luong_theo_cong', 'phu_cap', 'tang_ca', 'thuong', 'khau_tru_khac', 'gross', 'bhxh', 'bhyt', 'bhtn', 'bh_nld', 'bh_cty', 'thu_nhap_chiu_thue', 'giam_tru_npt', 'thu_nhap_tinh_thue', 'thue_tncn', 'tam_ung', 'thuc_nhan'] as const;

export function itemColumns(r: PayResult) {
  return { congChuan: r.cong_chuan, congThucTe: r.cong_thuc_te, luongTheoCong: r.luong_theo_cong, phuCap: r.phu_cap, tangCa: r.tang_ca, thuong: r.thuong, khauTruKhac: r.khau_tru_khac,
    gross: r.gross, bhxh: r.bhxh, bhyt: r.bhyt, bhtn: r.bhtn, bhNld: r.bh_nld, bhCty: r.bh_cty, thuNhapChiuThue: r.thu_nhap_chiu_thue, giamTruBanThan: r.giam_tru_ban_than,
    soNpt: r.so_npt, giamTruNpt: r.giam_tru_npt, thuNhapTinhThue: r.thu_nhap_tinh_thue, thueTncn: r.thue_tncn, tamUng: r.tam_ung, thucNhan: r.thuc_nhan };
}

/** Quét tăng ca từ dữ liệu chấm: tạo dòng 'chờ duyệt' cho ngày có số phút ≥ ngưỡng; dòng chờ duyệt cũ được cập nhật số phút, dòng đã duyệt/từ chối giữ nguyên */
export async function scanOvertime(tx: Tx, tenantId: string, month: string, empIds: string[] | null, today: string) {
  const { data: s } = await settingsFor(tx, month);
  const emps = (await tx.employee.findMany({ where: { status: 'active', ...(empIds ? { id: { in: empIds } } : {}) }, select: EMP_SELECT })) as Emp[];
  const { facts } = await attendanceFacts(tx, emps, month, s);
  const existing = await tx.overtimeRequest.findMany({ where: { employeeId: { in: emps.map((e) => e.id) }, workDate: { gte: monthRange(month).first, lte: monthRange(month).last } } });
  const ex = new Map(existing.map((x) => [x.employeeId + '|' + x.workDate, x]));
  let created = 0, updated = 0;
  for (const e of emps) for (const d of facts.get(e.id)!.days) {
    if (d.date >= today) continue;  // chỉ ngày đã qua
    const old = ex.get(e.id + '|' + d.date);
    if (d.otMin < s.ot.thresholdMin) { if (old && old.status === 'pending' && old.source === 'scan') { await tx.overtimeRequest.delete({ where: { id: old.id } }); } continue; }
    const note = d.holiday ? 'Làm ngày lễ' : !d.scheduled ? 'Làm ngày nghỉ (không có ca)' : 'Ở lại sau giờ ca ' + (d.shift ?? '');
    if (!old) { await tx.overtimeRequest.create({ data: { tenantId, employeeId: e.id, workDate: d.date, minutesRequested: d.otMin, note } }); created++; }
    else if (old.status === 'pending' && old.minutesRequested !== d.otMin) { await tx.overtimeRequest.update({ where: { id: old.id }, data: { minutesRequested: d.otMin } }); updated++; }
  }
  return { created, updated };
}
export { addDays };

/** Tính lại toàn bộ dòng lương của 1 bảng (xoá dòng cũ, ghi snapshot mới) */
export async function recomputeRun(tx: Tx, tenantId: string, runId: string, month: string) {
  const { items, skipped, settings, settingsFrom } = await computeMonth(tx, month, runId);
  await tx.payrollItem.deleteMany({ where: { runId } });
  const totals: Record<string, number> = Object.fromEntries(TOTAL_KEYS.map((k) => [k, 0]));
  for (const it of items) {
    for (const k of TOTAL_KEYS) totals[k] += (it.result as any)[k] as number;
    await tx.payrollItem.create({ data: { tenantId, runId, employeeId: it.emp.id, snapshot: { ...it.meta, input: it.input, result: it.result } as any, ...itemColumns(it.result) } });
  }
  totals.employees = items.length;
  await tx.payrollRun.update({ where: { id: runId }, data: { computedAt: new Date(), totals: { ...totals, skipped: skipped.length } as any, settings: { ...settings, effectiveFrom: settingsFrom } as any } });
  return { count: items.length, skipped, totals };
}

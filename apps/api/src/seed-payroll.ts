/* Dữ liệu mẫu tính lương: loại phụ cấp, cài đặt 2026, ngày lễ 2026, hồ sơ lương theo chức danh, phụ cấp,
   bổ sung chấm công tháng trước (chỉ ANPHAT, để có bảng lương đủ tháng), quét + duyệt tăng ca, bảng lương mẫu.
   - Gọi từ seed.ts và chạy riêng cho DB đang chạy:  node dist/seed-payroll.js
   - Idempotent, chỉ THÊM: không sửa/xoá dữ liệu có sẵn (nhân viên đã có hồ sơ lương / tháng đã có bảng lương thì bỏ qua). */
import { PrismaClient } from '@prisma/client';
import { addDays, DEFAULT_PAYROLL_SETTINGS, localDate, monthDays, toMin, weekday } from '@cc/shared';
import { recomputeRun, scanOvertime } from './payroll.logic';
import { DEFAULT_ALLOWANCE_TYPES } from './payroll.controller';
import type { Tx } from './prisma.service';

function rng(seed: string) { let s = 0; for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0; s = s || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const D = (s: string) => new Date(s + 'T00:00:00Z');
const prevMonth = (m: string, n = 1) => { const [y, mm] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mm - 1 - n, 1)); return d.toISOString().slice(0, 7); };

/** Ngày nghỉ lễ 2026 có hưởng lương cho NLĐ doanh nghiệp (nguồn: docs/luong.md) */
export const HOLIDAYS_2026: [string, string][] = [
  ['2026-01-01', 'Tết Dương lịch'],
  ['2026-02-16', 'Tết Nguyên đán (29 Tết)'], ['2026-02-17', 'Tết Nguyên đán (Mùng 1)'], ['2026-02-18', 'Tết Nguyên đán (Mùng 2)'], ['2026-02-19', 'Tết Nguyên đán (Mùng 3)'], ['2026-02-20', 'Tết Nguyên đán (Mùng 4)'],
  ['2026-04-26', 'Giỗ Tổ Hùng Vương (10/3 âm lịch)'], ['2026-04-27', 'Nghỉ bù Giỗ Tổ Hùng Vương'],
  ['2026-04-30', 'Ngày Chiến thắng 30/4'], ['2026-05-01', 'Quốc tế Lao động 1/5'],
  ['2026-09-01', 'Quốc khánh (ngày liền kề)'], ['2026-09-02', 'Quốc khánh 2/9'],
  ['2026-11-24', 'Ngày Văn hoá Việt Nam'],
];

/** Lương cơ bản theo chức danh (đồng/tháng) — [min, max] */
const BY_TITLE: [RegExp, number, number][] = [
  [/Giám đốc|Chủ xưởng/, 32_000_000, 35_000_000], [/Kế toán trưởng/, 22_000_000, 26_000_000], [/Trưởng phòng/, 18_000_000, 24_000_000], [/Quản lý chuỗi/, 20_000_000, 22_000_000],
  [/Quản lý kho/, 13_000_000, 16_000_000], [/Chuyên viên/, 11_000_000, 13_000_000], [/Kế toán viên|Thủ quỹ/, 10_000_000, 12_000_000], [/kinh doanh/i, 9_000_000, 11_000_000],
  [/trưởng nhóm|Tổ trưởng|Barista trưởng/, 10_000_000, 12_000_000], [/Thủ kho/, 9_000_000, 10_500_000], [/CSKH/, 8_500_000, 10_000_000], [/Tài xế/, 8_500_000, 10_000_000],
  [/Thợ in/, 8_500_000, 10_000_000], [/Nhân viên kho|Công nhân/, 7_000_000, 8_500_000], [/Barista|Thu ngân/, 6_500_000, 7_500_000], [/Phục vụ/, 6_000_000, 6_800_000],
];
const round = (n: number, to: number) => Math.round(n / to) * to;

async function inTenant<T>(app: PrismaClient, tenantId: string, fn: (tx: Tx) => Promise<T>) {
  return app.$transaction(async (tx) => { await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`; return fn(tx as Tx); }, { timeout: 120000, maxWait: 10000 });
}

export async function seedPayroll(db: PrismaClient, tenantId: string, opts: { appUrl?: string; today?: string } = {}) {
  const today = opts.today ?? localDate(new Date()); const M = today.slice(0, 7), M1 = prevMonth(M), M2 = prevMonth(M, 2);
  const n = { types: 0, settings: 0, holidays: 0, profiles: 0, allowances: 0, punches: 0, otCreated: 0, otApproved: 0, runs: [] as string[] };
  const t = await db.tenant.findUniqueOrThrow({ where: { id: tenantId } });

  // ---- loại phụ cấp, cài đặt, ngày lễ ----
  if (!(await db.allowanceType.count({ where: { tenantId } }))) { for (const a of DEFAULT_ALLOWANCE_TYPES) await db.allowanceType.create({ data: { tenantId, ...a } }); n.types = DEFAULT_ALLOWANCE_TYPES.length; }
  if (!(await db.payrollSetting.count({ where: { tenantId } }))) {
    // trước 01/07/2026 lương cơ sở 2.340.000 (trần BHXH 46,8tr); từ 01/07/2026 mức tham chiếu 2.530.000 (trần 50,6tr)
    await db.payrollSetting.create({ data: { tenantId, effectiveFrom: D('2026-01-01'), data: { ...DEFAULT_PAYROLL_SETTINGS, refSalary: 2_340_000, weekendDays: t.code === 'MOCLAN' ? [] : [0] } as any } });
    await db.payrollSetting.create({ data: { tenantId, effectiveFrom: D('2026-07-01'), data: { ...DEFAULT_PAYROLL_SETTINGS, weekendDays: t.code === 'MOCLAN' ? [] : [0] } as any } });
    n.settings = 2;
  }
  const hasHol = new Set((await db.holiday.findMany({ where: { tenantId }, select: { date: true } })).map((h) => h.date));
  for (const [date, name] of HOLIDAYS_2026) if (!hasHol.has(date)) { await db.holiday.create({ data: { tenantId, date, name } }); n.holidays++; }

  // ---- hồ sơ lương + phụ cấp (chỉ cho nhân viên chưa có hồ sơ nào) ----
  const types = await db.allowanceType.findMany({ where: { tenantId } }); const T = (name: string) => types.find((x) => x.name === name);
  const emps = await db.employee.findMany({ where: { tenantId }, orderBy: { code: 'asc' } });
  const withProfile = new Set((await db.salaryProfile.findMany({ where: { tenantId }, select: { employeeId: true } })).map((x) => x.employeeId));
  for (const e of emps) {
    if (withProfile.has(e.id)) continue;
    const r = rng('pay-' + t.code + e.code);
    const hourly = t.code === 'MOCLAN' && /Phục vụ|Thu ngân|^Barista$/.test(e.title) && r() < 0.55;
    const row = BY_TITLE.find(([re]) => re.test(e.title)); const [lo, hi] = row ? [row[1], row[2]] : [7_000_000, 9_000_000];
    const base = round(lo + (hi - lo) * r(), 100_000);
    const declareLow = !hourly && base > 12_000_000 && r() < 0.35;   // khai lương đóng BH thấp hơn lương thực (thường gặp) — vẫn ≥ sàn vùng
    const from = e.joinedAt && e.joinedAt > '2026-01-01' ? e.joinedAt : '2026-01-01';
    await db.salaryProfile.create({ data: { tenantId, employeeId: e.id, effectiveFrom: D(from), payType: hourly ? 'gio' : 'thang', baseSalary: hourly ? 0 : base, hourlyRate: hourly ? round(25_000 + 5_000 * r(), 1_000) : 0,
      insuranceSalary: declareLow ? round(base * 0.6, 100_000) : null, insuranceMode: 'auto', note: hourly ? 'Bán thời gian, trả theo giờ' : 'Theo hợp đồng lao động' } });
    n.profiles++;
    // tăng lương giữa năm cho một số người (lịch sử)
    if (!hourly && r() < 0.25 && from < '2026-06-01') { await db.salaryProfile.create({ data: { tenantId, employeeId: e.id, effectiveFrom: D('2026-07-01'), payType: 'thang', baseSalary: round(base * 1.08, 100_000), hourlyRate: 0, insuranceSalary: declareLow ? round(base * 0.65, 100_000) : null, note: 'Tăng lương định kỳ 7/2026' } }); n.profiles++; }
    if (hourly) continue;
    const add = async (name: string, amount: number) => { const ty = T(name); if (ty) { await db.employeeAllowance.create({ data: { tenantId, employeeId: e.id, allowanceTypeId: ty.id, amount, effectiveFrom: D(from) } }); n.allowances++; } };
    await add('Phụ cấp ăn trưa', 730_000);
    if (/Tài xế|kinh doanh/i.test(e.title)) await add('Xăng xe', 500_000);
    if (/Trưởng|Quản lý|Giám đốc|kinh doanh|Kế toán trưởng|Chủ xưởng/i.test(e.title)) await add('Điện thoại', 300_000);
    if (e.role !== 'staff' || /Trưởng|Quản lý|trưởng/.test(e.title)) await add('Trách nhiệm', /Giám đốc|Chủ xưởng/.test(e.title) ? 3_000_000 : /Trưởng phòng|Kế toán trưởng|Quản lý chuỗi/.test(e.title) ? 2_000_000 : 1_000_000);
    if (/kho|Tài xế|Công nhân|Thợ in/i.test(e.title)) await add('Chuyên cần', 500_000);
  }

  // ---- ANPHAT: bổ sung chấm công từ đầu tháng M-2 tới trước ngày có dữ liệu (để bảng lương M-2, M-1 đủ tháng) ----
  if (t.code === 'ANPHAT') {
    const firstPunch = await db.punch.findFirst({ where: { tenantId }, orderBy: { workDate: 'asc' }, select: { workDate: true } });
    const startFill = M2 + '-01'; const endFill = firstPunch ? addDays(firstPunch.workDate, -1) : addDays(today, -1);
    const already = await db.punch.count({ where: { tenantId, workDate: { gte: startFill, lte: endFill } } });
    if (!already && startFill <= endFill) {
      const [shifts, branches, holidays] = await Promise.all([db.shift.findMany({ where: { tenantId } }), db.branch.findMany({ where: { tenantId } }), db.holiday.findMany({ where: { tenantId } })]);
      const sById = new Map(shifts.map((s) => [s.id, s])); const bById = new Map(branches.map((b) => [b.id, b])); const hol = new Set(holidays.map((h) => h.date));
      // văn phòng làm sáng thứ 7 (ca T7) như lịch hiện tại → thêm lịch T7 cho các thứ 7 trong kỳ bổ sung (chỉ khi chưa có lịch)
      const t7 = shifts.find((s) => s.code === 'T7'); const hc = shifts.find((s) => s.code === 'HC');
      const sat: any[] = [];
      if (t7 && hc) { const existing = new Set((await db.schedule.findMany({ where: { tenantId, date: { gte: startFill, lte: endFill } }, select: { employeeId: true, date: true } })).map((x) => x.employeeId + '|' + x.date));
        for (const e of emps) if (e.defaultShiftId === hc.id) for (let d = startFill; d <= endFill; d = addDays(d, 1)) if (weekday(d) === 6 && !existing.has(e.id + '|' + d)) sat.push({ tenantId, employeeId: e.id, date: d, shiftId: t7.id });
        if (sat.length) await db.schedule.createMany({ data: sat }); }
      const satSet = new Set(sat.map((x) => x.employeeId + '|' + x.date));
      const rows: any[] = []; const nowMs = Date.now();
      for (const e of emps.filter((x) => x.status === 'active')) {
        const pr = rng('fill-' + e.code); const b = bById.get(e.branchId)!; const wifi = (b.wifi as any[])[0] ?? null;
        for (let d = startFill; d <= endFill; d = addDays(d, 1)) {
          if (e.daysOff.includes(weekday(d)) || !e.defaultShiftId) continue;
          const s = satSet.has(e.id + '|' + d) ? t7! : sById.get(e.defaultShiftId)!; const x = pr();
          if (hol.has(d) && x > 0.15) continue;           // ngày lễ: phần lớn nghỉ, vài người trực
          if (x < 0.03) continue;                          // vắng
          const st = toMin(s.start); let en = toMin(s.end); if (s.overnight) en += 1440;
          const late = x < 0.12 ? Math.floor(6 + pr() * 30) : 0;
          const ot = pr() < 0.12 ? Math.floor(40 + pr() * 140) : 0;   // ở lại tăng ca
          const at = (m: number) => new Date(Date.parse(d + 'T00:00:00+07:00') + m * 60000 + Math.floor(pr() * 59) * 1000);
          const tIn = at(late ? st + late : st - Math.floor(2 + pr() * 20)); if (tIn.getTime() > nowMs) continue;
          const base = { tenantId, employeeId: e.id, workDate: d, shiftId: s.id, branchId: b.id, lat: b.lat, lng: b.lng, accuracy: 10, distanceM: Math.floor(pr() * b.radiusM * 0.6), wifiSsid: wifi?.ssid ?? null, wifiBssid: wifi?.bssid ?? null, method: wifi ? 'wifi' : 'gps', status: 'ok', note: '', offline: false };
          rows.push({ ...base, type: 'in', at: tIn, receivedAt: tIn });
          if (pr() < 0.05) continue;                       // quên chấm ra
          const tOut = at(ot ? en + ot : en + Math.floor(pr() * 20)); if (tOut.getTime() > nowMs) continue;
          rows.push({ ...base, type: 'out', at: tOut, receivedAt: tOut, note: ot ? 'Ở lại xử lý đơn hàng' : '' });
        }
      }
      for (let i = 0; i < rows.length; i += 1000) await db.punch.createMany({ data: rows.slice(i, i + 1000) });
      n.punches = rows.length;
    }
  }

  // ---- tăng ca + bảng lương: qua kết nối app (RLS) để dùng đúng logic của API ----
  const appUrl = opts.appUrl ?? process.env.APP_DATABASE_URL;
  if (appUrl) {
    const app = new PrismaClient({ datasources: { db: { url: appUrl } } });
    try {
      const admin = emps.find((e) => e.role === 'admin');
      for (const m of t.code === 'ANPHAT' ? [M2, M1, M] : [M1, M]) {
        const r = await inTenant(app, tenantId, (tx) => scanOvertime(tx, tenantId, m, null, today)); n.otCreated += r.created;
        if (m === M) continue;   // tháng hiện tại để chờ duyệt (demo màn duyệt)
        const pend = await db.overtimeRequest.findMany({ where: { tenantId, status: 'pending', workDate: { gte: m + '-01', lte: m + '-31' } }, orderBy: { workDate: 'asc' } });
        for (const o of pend) {
          const pr = rng('ot-' + o.id.slice(0, 8)); const x = pr();
          if (m === M1 && x > 0.75) continue;  // tháng trước: còn vài dòng chờ duyệt
          const ok = x < 0.9;
          await db.overtimeRequest.update({ where: { id: o.id }, data: { status: ok ? 'approved' : 'rejected', minutesApproved: ok ? (pr() < 0.2 ? Math.floor(o.minutesRequested / 30) * 30 : o.minutesRequested) : 0, approvedBy: admin?.id ?? null, approvedAt: new Date(), reviewReason: ok ? null : 'Không có yêu cầu tăng ca' } });
          if (ok) n.otApproved++;
        }
      }
      if (t.code === 'ANPHAT') {
        for (const [m, lock] of [[M2, true], [M1, false]] as const) {
          if (await db.payrollRun.findFirst({ where: { tenantId, month: m } })) continue;
          const run = await db.payrollRun.create({ data: { tenantId, month: m, createdBy: admin?.id ?? null } });
          if (!lock) { // vài khoản điều chỉnh mẫu cho tháng nháp
            const some = emps.filter((e) => e.status === 'active').slice(3, 6);
            if (some[0]) await db.payrollAdjustment.create({ data: { tenantId, runId: run.id, employeeId: some[0].id, type: 'thuong', amount: 1_000_000, taxable: true, note: 'Thưởng doanh số', createdBy: admin?.id ?? null } });
            if (some[1]) await db.payrollAdjustment.create({ data: { tenantId, runId: run.id, employeeId: some[1].id, type: 'tam_ung', amount: 2_000_000, taxable: false, note: 'Tạm ứng giữa tháng', createdBy: admin?.id ?? null } });
          }
          await inTenant(app, tenantId, (tx) => recomputeRun(tx, tenantId, run.id, m));
          if (lock) await db.payrollRun.update({ where: { id: run.id }, data: { status: 'chot', lockedBy: admin?.id ?? null, lockedAt: new Date() } });
          n.runs.push(m + (lock ? ' (đã chốt)' : ' (nháp)'));
        }
      }
    } finally { await app.$disconnect(); }
  }
  if (n.types + n.settings + n.holidays + n.profiles + n.allowances + n.punches + n.otCreated + n.runs.length) await db.auditLog.create({ data: { tenantId, actorName: 'Hệ thống', action: 'seed.payroll', detail: n as any } });
  return n;
}

if (require.main === module) {
  const db = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  (async () => {
    for (const code of ['ANPHAT', 'MOCLAN', 'HOABINH']) {
      const t = await db.tenant.findUnique({ where: { code } }); if (!t) { console.log(code + ': không có'); continue; }
      console.log(code + ':', JSON.stringify(await seedPayroll(db, t.id)));
    }
  })().finally(() => db.$disconnect());
}
export { monthDays };

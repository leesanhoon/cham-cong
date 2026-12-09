/* Dữ liệu mẫu nghỉ phép & giải trình:
   - Loại nghỉ mặc định (Điều 113–115 BLLĐ 2019) + cài đặt mặc định cho mỗi công ty.
   - ~30% nhân viên có đơn nghỉ trong 3 tháng gần nhất (tới hết tháng hiện tại): phép năm (có nửa ngày), việc riêng, không lương, ốm, công tác.
     Ngày đã qua chỉ dùng ngày có ca mà KHÔNG có lần chấm nào (ngày "vắng" thành ngày nghỉ có đơn); nửa ngày chỉ đặt ở ngày tương lai.
   - Giải trình: quên chấm ra (ngày chỉ có lần chấm vào), đi trễ có lý do — đã duyệt (cũ) và chờ duyệt (gần đây).
   - Bỏ qua tháng có bảng lương đã chốt. Sau đó tính lại bảng lương NHÁP để phản ánh nghỉ phép.
   - Idempotent, chỉ THÊM: công ty đã có đơn do hệ thống tạo (created_by IS NULL) thì bỏ qua phần đơn/giải trình.
   Chạy riêng cho DB đang chạy:  node dist/seed-leave.js */
import { PrismaClient } from '@prisma/client';
import { addDays, localDate, monthDays, toMin } from '@cc/shared';
import type { Tx } from './prisma.service';
import { balanceOf, ensureLeaveTypes, explanationPunches, leaveDates, leaveSettings } from './leave.logic';
import { recomputeRun } from './payroll.logic';
import { summarize } from './attendance.controller';

function rng(seed: string) { let s = 0; for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0; s = s || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const prevMonth = (m: string, n = 1) => { const [y, mm] = m.split('-').map(Number); return new Date(Date.UTC(y, mm - 1 - n, 1)).toISOString().slice(0, 7); };
async function inTenant<T>(app: PrismaClient, tenantId: string, fn: (tx: Tx) => Promise<T>) {
  return app.$transaction(async (tx) => { await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`; return fn(tx as Tx); }, { timeout: 180000, maxWait: 10000 });
}

const REASONS: Record<string, string[]> = {
  phep_nam: ['Về quê thăm gia đình', 'Nghỉ phép du lịch cùng gia đình', 'Giải quyết việc cá nhân', 'Đưa con đi khám bệnh', 'Làm thủ tục giấy tờ nhà đất'],
  ket_hon: ['Đám cưới của bản thân'], con_ket_hon: ['Đám cưới con'], tang: ['Gia đình có tang'],
  khong_luong: ['Việc gia đình đột xuất, đã hết phép', 'Chăm người thân nằm viện'],
  om: ['Sốt siêu vi, có giấy bác sĩ', 'Viêm họng cấp, nghỉ theo chỉ định'],
  cong_tac: ['Công tác chi nhánh Bình Dương', 'Gặp khách hàng tại Đồng Nai', 'Hội thảo ngành tại Hà Nội'],
};

export async function seedLeave(db: PrismaClient, tenantId: string, opts: { appUrl?: string; today?: string } = {}) {
  const today = opts.today ?? localDate(new Date()); const M = today.slice(0, 7);
  const months = [prevMonth(M, 2), prevMonth(M, 1), M];
  const n = { types: 0, requests: 0, pending: 0, explanations: 0, recomputed: [] as string[] };
  const appUrl = opts.appUrl ?? process.env.APP_DATABASE_URL; if (!appUrl) return n;
  const app = new PrismaClient({ datasources: { db: { url: appUrl } } });
  try {
    n.types = await inTenant(app, tenantId, (tx) => ensureLeaveTypes(tx, tenantId));
    const done = await inTenant(app, tenantId, (tx) => tx.leaveRequest.count({ where: { createdBy: null } }));
    if (!done) {
      const locked = new Set((await db.payrollRun.findMany({ where: { tenantId, status: { not: 'nhap' } }, select: { month: true } })).map((r) => r.month));
      const open = months.filter((m) => !locked.has(m));
      if (open.length) await inTenant(app, tenantId, async (tx) => {
        const emps = await tx.employee.findMany({ where: { status: 'active' }, orderBy: { code: 'asc' } });
        const admin = emps.find((e) => e.role === 'admin');
        const types = new Map((await tx.leaveType.findMany()).map((t) => [t.key, t]));
        const s = await leaveSettings(tx);
        const first = open[0] + '-01'; const lastDays = monthDays(M); const last = lastDays[lastDays.length - 1];
        const dates: string[] = []; for (let d = first; d <= last; d = addDays(d, 1)) if (open.includes(d.slice(0, 7))) dates.push(d);
        const pastDates = dates.filter((d) => d < today);
        const { out, sById } = await summarize(tx, emps, pastDates);
        const hols = new Set((await tx.holiday.findMany({ where: { date: { gte: first, lte: last } } })).map((h) => h.date));
        const used = new Set<string>();
        const add = async (e: typeof emps[number], key: string, from: string, to: string, part: 'full' | 'am' | 'pm', approved: boolean, pr: () => number) => {
          const t = types.get(key)!; const r = await leaveDates(tx, e, from, to, part);
          if (!r.dates.length || r.dates.some((d) => used.has(e.id + '|' + d.date))) return false;
          if (t.maxDaysPerRequest != null && r.days > t.maxDaysPerRequest) return false;
          if (t.usesBalance) { const b = await balanceOf(tx, e, Number(from.slice(0, 4)), s); if (b.remaining < r.days) return false; }
          await tx.leaveRequest.create({ data: { tenantId, employeeId: e.id, leaveTypeId: t.id, fromDate: from, toDate: to, part, days: r.days, dates: r.dates as any, reason: REASONS[key][Math.floor(pr() * REASONS[key].length)],
            status: approved ? 'approved' : 'pending', createdBy: null, ...(approved ? { reviewedBy: admin?.id ?? null, reviewedAt: new Date(), reviewReason: null } : {}) } });
          for (const d of r.dates) used.add(e.id + '|' + d.date);
          n.requests++; if (!approved) n.pending++;
          return true;
        };
        for (const e of emps) {
          const pr = rng('leave-' + e.id);
          if (pr() > 0.32) continue;
          const want = pr() < 0.35 ? 2 : 1;
          // ngày đã qua có ca, không lễ, không có lần chấm nào → ứng viên nghỉ cả ngày
          const absentPast = pastDates.filter((d) => { const x = out.get(e.id + '|' + d)!; return x.shiftId && !hols.has(d) && x.code === 'absent'; });
          const future = dates.filter((d) => d > today && !hols.has(d));
          for (let k = 0; k < want; k++) {
            const x = pr(); const key = x < 0.55 ? 'phep_nam' : x < 0.65 ? (pr() < 0.5 ? 'tang' : 'con_ket_hon') : x < 0.75 ? 'khong_luong' : x < 0.87 ? 'om' : 'cong_tac';
            const usePast = absentPast.length && (pr() < 0.6 || !future.length);
            if (usePast) { const d = absentPast[Math.floor(pr() * absentPast.length)]; await add(e, key, d, d, 'full', true, pr); continue; }
            if (!future.length) continue;
            const d = future[Math.floor(pr() * future.length)];
            const half = key === 'phep_nam' && pr() < 0.4;
            const len = half ? 0 : key === 'con_ket_hon' ? 0 : Math.floor(pr() * 3);
            await add(e, key, d, addDays(d, len), half ? (pr() < 0.5 ? 'am' : 'pm') : 'full', pr() < 0.65, pr);
          }
        }
        // ---- giải trình ----
        const win = addDays(today, -s.explainWindowDays);
        for (const e of emps) {
          const pr = rng('exp-' + e.id);
          if (pr() > 0.5) continue;
          for (const d of pastDates) {
            const x = out.get(e.id + '|' + d)!; if (!x.shiftId || used.has(e.id + '|' + d)) continue;
            const sh = sById.get(x.shiftId)!;
            let data: { type: string; inTime: string | null; outTime: string | null; reason: string } | null = null;
            if (x.code === 'noout' && pr() < 0.6) data = { type: 'quen_ra', inTime: null, outTime: sh.end, reason: 'Hết ca vội về, quên bấm chấm ra' };
            else if (x.code === 'late' && x.late >= 15 && pr() < 0.12) data = { type: 'tre_som', inTime: null, outTime: null, reason: pr() < 0.5 ? 'Kẹt xe do ngập nước đường' : 'Xe hỏng dọc đường, có báo trưởng nhóm' };
            if (!data) continue;
            const pending = d >= win && pr() < 0.7;
            const xr = await tx.attendanceExplanation.create({ data: { tenantId, employeeId: e.id, workDate: d, ...data, status: pending ? 'pending' : 'approved', createdBy: null, ...(pending ? {} : { reviewedBy: admin?.id ?? null, reviewedAt: new Date() }) } });
            if (!pending) { const ids = await explanationPunches(tx, xr, e, admin?.id ?? null, sById as any); if (ids.length) await tx.attendanceExplanation.update({ where: { id: xr.id }, data: { punchIds: ids } }); }
            n.explanations++;
          }
        }
        void toMin;
      });
    }
    // bảng lương nháp: tính lại để phản ánh nghỉ phép
    const drafts = await db.payrollRun.findMany({ where: { tenantId, status: 'nhap' } });
    for (const r of drafts) { await inTenant(app, tenantId, (tx) => recomputeRun(tx, tenantId, r.id, r.month)); n.recomputed.push(r.month); }
  } finally { await app.$disconnect(); }
  if (n.types + n.requests + n.explanations) await db.auditLog.create({ data: { tenantId, actorName: 'Hệ thống', action: 'seed.leave', detail: n as any } });
  return n;
}

if (require.main === module) {
  const db = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  (async () => {
    for (const code of ['ANPHAT', 'MOCLAN', 'HOABINH']) {
      const t = await db.tenant.findUnique({ where: { code } }); if (!t) { console.log(code + ': không có'); continue; }
      console.log(code + ':', JSON.stringify(await seedLeave(db, t.id)));
    }
  })().finally(() => db.$disconnect());
}

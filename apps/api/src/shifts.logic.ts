import { addDays, localDate, minutesFromDate, toMin, weekday } from '@cc/shared';
import { Tx } from './prisma.service';

export interface EmpLite { id: string; defaultShiftId: string | null; daysOff: number[] }
export interface ShiftRow { id: string; code: string; name: string; start: string; end: string; breakMin: number; graceMin: number; overnight: boolean; color: string }

/** Ca của từng nhân viên cho từng ngày: lịch xếp tay (schedules) ghi đè ca mặc định. */
export async function shiftMap(tx: Tx, emps: EmpLite[], dates: string[]) {
  const rows = dates.length ? await tx.schedule.findMany({ where: { employeeId: { in: emps.map((e) => e.id) }, date: { gte: dates[0], lte: dates[dates.length - 1] } } }) : [];
  const ovr = new Map(rows.map((r) => [r.employeeId + '|' + r.date, r.shiftId]));
  const res = new Map<string, { shiftId: string | null; manual: boolean }>();
  for (const e of emps) for (const d of dates) {
    const k = e.id + '|' + d;
    if (ovr.has(k)) res.set(k, { shiftId: ovr.get(k)!, manual: true });
    else res.set(k, { shiftId: e.daysOff.includes(weekday(d)) ? null : e.defaultShiftId, manual: false });
  }
  return res;
}

/** Lần chấm lúc `at` thuộc ngày công nào, ca nào (xử lý ca qua đêm của hôm trước). */
export async function resolveWorkDay(tx: Tx, emp: EmpLite, at: Date, shifts: ShiftRow[]) {
  const today = localDate(at), yesterday = addDays(today, -1);
  const m = await shiftMap(tx, [emp], [yesterday, today]);
  const byId = new Map(shifts.map((s) => [s.id, s]));
  const ys = m.get(emp.id + '|' + yesterday)!.shiftId; const yShift = ys ? byId.get(ys) : undefined;
  if (yShift && yShift.overnight) {
    const minsFromY = minutesFromDate(yesterday, at);
    if (minsFromY <= toMin(yShift.end) + 1440 + 240) return { workDate: yesterday, shift: yShift, minutes: minsFromY };
  }
  const ts = m.get(emp.id + '|' + today)!.shiftId;
  return { workDate: today, shift: ts ? byId.get(ts) ?? null : null, minutes: minutesFromDate(today, at) };
}

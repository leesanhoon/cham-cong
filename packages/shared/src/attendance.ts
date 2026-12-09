import { toMin } from './time';

export interface ShiftLite { id: string; code: string; name: string; start: string; end: string; breakMin: number; graceMin: number; overnight: boolean }
export interface PunchLite { type: 'in' | 'out'; minutes: number; status: string }  // minutes tính từ 00:00 của ngày công
export type DayCode = 'ok' | 'late' | 'absent' | 'noout' | 'noin' | 'working' | 'notyet' | 'pending' | 'off' | 'future' | 'extra' | 'leave';
export interface DaySummary {
  code: DayCode; work: number; late: number; early: number; inMin: number | null; outMin: number | null; pending: boolean;
  /** Nghỉ phép đã duyệt trong ngày (nếu có) */
  leave?: { cell: string; part: 'full' | 'am' | 'pm'; paid: boolean; countsAsWork: boolean; name: string } | null;
  /** Công nghỉ có lương được tính (phép năm, việc riêng có lương) — cộng vào công thực tế */
  leavePaid?: number;
  /** Công nghỉ không lương (không lương / ốm / thai sản) */
  leaveUnpaid?: number;
  /** Trễ/sớm đã được giải trình và duyệt → không tính trễ */
  excused?: boolean;
}
export interface DayExtras { leave?: DaySummary['leave']; excuseLate?: boolean; excuseEarly?: boolean }

/**
 * Áp dụng nghỉ phép / giải trình đã duyệt lên kết quả 1 ngày (không sửa lần chấm gốc).
 * - Nghỉ cả ngày: mã 'leave'; công tác (countsAsWork) tính đủ công đi làm; nghỉ có lương → leavePaid; còn lại → leaveUnpaid.
 * - Nghỉ nửa ngày: nửa còn lại tính theo lần chấm (tối đa ½ công); nghỉ sáng thì không tính trễ, nghỉ chiều không tính về sớm.
 * - Giải trình trễ/sớm đã duyệt: bỏ phút trễ/sớm.
 */
export function applyDayExtras(s: DaySummary, shift: ShiftLite | null, x: DayExtras | undefined): DaySummary {
  if (!x || (!x.leave && !x.excuseLate && !x.excuseEarly)) return s;
  const r: DaySummary = { ...s, leave: x.leave ?? null, leavePaid: 0, leaveUnpaid: 0 };
  if (!shift) return r;
  const st = toMin(shift.start); let en = toMin(shift.end); if (shift.overnight) en += 1440;
  const full = en - st - shift.breakMin <= 300 ? 0.5 : 1;
  const lv = x.leave;
  let exL = !!x.excuseLate, exE = !!x.excuseEarly;
  if (lv && lv.part === 'am') exL = true;
  if (lv && lv.part === 'pm') exE = true;
  if (exL && r.late) { r.late = 0; r.excused = true; }
  if (exE && r.early) { r.early = 0; r.excused = true; }
  if (r.code === 'late' && !r.late && !r.early) r.code = 'ok';
  if (lv) {
    const lw = lv.part === 'full' ? full : full / 2;
    if (lv.part === 'full') { r.code = 'leave'; r.work = 0; }
    else r.work = Math.min(r.work, full / 2);
    if (lv.countsAsWork) r.work += lw;
    else if (lv.paid) r.leavePaid = lw;
    else r.leaveUnpaid = lw;
  }
  return r;
}

export const isOvernight = (s: { start: string; end: string }) => toMin(s.end) <= toMin(s.start);

/** Tính công 1 ngày. `nowMin`: phút hiện tại tính từ 00:00 của `date` (âm/null nếu ngày đã qua hẳn). */
export function summarizeDay(shift: ShiftLite | null, punches: PunchLite[], date: string, today: string, nowMin: number): DaySummary {
  const valid = punches.filter((p) => p.status !== 'rejected');
  const ins = valid.filter((p) => p.type === 'in').sort((a, b) => a.minutes - b.minutes);
  const outs = valid.filter((p) => p.type === 'out').sort((a, b) => b.minutes - a.minutes);
  const inP = ins[0], outP = outs[0];
  const res: DaySummary = { code: 'off', work: 0, late: 0, early: 0, inMin: inP?.minutes ?? null, outMin: outP?.minutes ?? null, pending: valid.some((p) => p.status === 'pending') };
  if (!shift) { if (inP) res.code = 'extra'; return res; }
  if (date > today) { res.code = 'future'; return res; }
  const st = toMin(shift.start); let en = toMin(shift.end); if (shift.overnight) en += 1440;
  const isToday = date === today || (shift.overnight && nowMin < en + 120 && date < today && nowMin >= 0);
  if (!inP && !outP) { res.code = isToday && nowMin < en ? 'notyet' : 'absent'; if (res.code === 'absent' && isToday) res.code = 'absent'; return res; }
  if (inP && inP.minutes - st > shift.graceMin) res.late = inP.minutes - st;
  if (outP && en - outP.minutes > shift.graceMin) res.early = en - outP.minutes;
  const full = en - st - shift.breakMin <= 300 ? 0.5 : 1;
  if (inP && outP) { res.work = full; res.code = res.late || res.early ? 'late' : 'ok'; }
  else if (inP) { if (isToday && nowMin < en + 120) { res.code = 'working'; } else { res.code = 'noout'; res.work = full / 2; } }
  else { res.code = 'noin'; res.work = full / 2; }
  if (res.pending) res.code = 'pending';
  return res;
}

export const DAY_CODE_LABEL: Record<DayCode, string> = {
  ok: 'Đủ công', late: 'Trễ/sớm', absent: 'Vắng', noout: 'Quên chấm ra', noin: 'Thiếu chấm vào', working: 'Đang làm',
  notyet: 'Chưa chấm', pending: 'Chờ duyệt', off: 'Nghỉ', future: '—', extra: 'Ngoài lịch', leave: 'Nghỉ phép',
};
export const DAY_CODE_CELL: Record<DayCode, string> = { ok: '✓', late: 'T', absent: 'V', noout: '½', noin: '½', working: '•', notyet: '–', pending: '?', off: '', future: '', extra: '+', leave: 'P' };
/** Ký hiệu ô bảng công có tính nghỉ phép: P/R/KL/Ô/TS/CT, nửa ngày thêm ½ (vd ½P) */
export const dayCell = (d: Pick<DaySummary, 'code' | 'leave'>) => (d.leave ? (d.leave.part === 'full' ? d.leave.cell : '½' + d.leave.cell) : DAY_CODE_CELL[d.code]);

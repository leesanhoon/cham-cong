import { toMin } from './time';

export interface ShiftLite { id: string; code: string; name: string; start: string; end: string; breakMin: number; graceMin: number; overnight: boolean }
export interface PunchLite { type: 'in' | 'out'; minutes: number; status: string }  // minutes tính từ 00:00 của ngày công
export type DayCode = 'ok' | 'late' | 'absent' | 'noout' | 'noin' | 'working' | 'notyet' | 'pending' | 'off' | 'future' | 'extra';
export interface DaySummary { code: DayCode; work: number; late: number; early: number; inMin: number | null; outMin: number | null; pending: boolean }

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
  notyet: 'Chưa chấm', pending: 'Chờ duyệt', off: 'Nghỉ', future: '—', extra: 'Ngoài lịch',
};
export const DAY_CODE_CELL: Record<DayCode, string> = { ok: '✓', late: 'T', absent: 'V', noout: '½', noin: '½', working: '•', notyet: '–', pending: '?', off: '', future: '', extra: '+' };

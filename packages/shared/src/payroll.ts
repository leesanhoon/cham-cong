/* Tính lương tháng — hàm thuần (không đụng DB), dùng chung cho API, web và test.
   Mọi số tiền làm tròn đến đồng (Math.round). Nguồn các tham số pháp lý: docs/luong.md */

export interface PitBracket { upTo: number | null; rate: number }
export interface InsRates { bhxh: number; bhyt: number; bhtn: number }
export type LateMode = 'none' | 'per_minute' | 'per_time';

export interface PayrollSettingsData {
  /** Biểu thuế luỹ tiến từng phần (tháng). upTo = trần bậc (đồng), null = bậc cuối */
  pitBrackets: PitBracket[];
  selfDeduction: number;        // giảm trừ bản thân / tháng
  dependentDeduction: number;   // giảm trừ mỗi người phụ thuộc / tháng
  empRates: InsRates;           // tỷ lệ NLĐ đóng
  coRates: InsRates;            // tỷ lệ công ty đóng
  refSalary: number;            // mức tham chiếu (lương cơ sở) — trần BHXH/BHYT = capMultiplier × refSalary
  capMultiplier: number;        // 20
  regionMin: Record<string, number>;  // lương tối thiểu vùng '1'..'4' — sàn đóng BH, trần BHTN = 20 × vùng
  hoursPerDay: number;          // 8 — quy đổi lương giờ tăng ca của nhân viên lương tháng
  weekendDays: number[];        // ngày nghỉ hằng tuần tính tăng ca 200% (0 = CN, 6 = T7)
  ot: { thresholdMin: number; weekday: number; weekend: number; holiday: number; countBeforeShift: boolean;
    /** 'premium': chỉ phần trả cao hơn lương giờ bình thường được miễn thuế (TT 111/2013); 'full': miễn toàn bộ (khoản 8 Điều 4 Luật 109/2025/QH15) */
    taxExempt: 'premium' | 'full' };
  latePenalty: { mode: LateMode; amount: number };
  /** Cho nhân viên xem phiếu lương (tháng đã chốt) trên app */
  staffPayslips: boolean;
}

export const DEFAULT_PAYROLL_SETTINGS: PayrollSettingsData = {
  pitBrackets: [{ upTo: 10_000_000, rate: 0.05 }, { upTo: 30_000_000, rate: 0.1 }, { upTo: 60_000_000, rate: 0.2 }, { upTo: 100_000_000, rate: 0.3 }, { upTo: null, rate: 0.35 }],
  selfDeduction: 15_500_000, dependentDeduction: 6_200_000,
  empRates: { bhxh: 0.08, bhyt: 0.015, bhtn: 0.01 },
  coRates: { bhxh: 0.175, bhyt: 0.03, bhtn: 0.01 },
  refSalary: 2_530_000, capMultiplier: 20,
  regionMin: { '1': 5_310_000, '2': 4_730_000, '3': 4_140_000, '4': 3_700_000 },
  hoursPerDay: 8, weekendDays: [0],
  ot: { thresholdMin: 30, weekday: 1.5, weekend: 2, holiday: 3, countBeforeShift: false, taxExempt: 'premium' },
  latePenalty: { mode: 'none', amount: 0 },
  staffPayslips: true,
};

/** Gộp cài đặt lưu trong DB với mặc định (thiếu trường nào lấy mặc định) */
export function mergeSettings(d: Partial<PayrollSettingsData> | null | undefined): PayrollSettingsData {
  const x = (d || {}) as any; const D = DEFAULT_PAYROLL_SETTINGS;
  return { ...D, ...x, empRates: { ...D.empRates, ...(x.empRates || {}) }, coRates: { ...D.coRates, ...(x.coRates || {}) },
    regionMin: { ...D.regionMin, ...(x.regionMin || {}) }, ot: { ...D.ot, ...(x.ot || {}) }, latePenalty: { ...D.latePenalty, ...(x.latePenalty || {}) },
    pitBrackets: Array.isArray(x.pitBrackets) && x.pitBrackets.length ? x.pitBrackets : D.pitBrackets, weekendDays: Array.isArray(x.weekendDays) ? x.weekendDays : D.weekendDays };
}

const R = (n: number) => Math.round(n);

/** Thuế TNCN luỹ tiến từng phần trên thu nhập tính thuế tháng */
export function pitMonthly(taxable: number, brackets: PitBracket[] = DEFAULT_PAYROLL_SETTINGS.pitBrackets): number {
  if (taxable <= 0) return 0;
  let tax = 0, lo = 0;
  for (const b of brackets) {
    const hi = b.upTo ?? Infinity; if (taxable <= lo) break;
    tax += (Math.min(taxable, hi) - lo) * b.rate; lo = hi;
  }
  return R(tax);
}
/** Chi tiết từng bậc (để giải thích cho nhân viên) */
export function pitSteps(taxable: number, brackets: PitBracket[]) {
  const out: { from: number; to: number; rate: number; tax: number }[] = []; let lo = 0;
  for (const b of brackets) { const hi = b.upTo ?? Infinity; if (taxable <= lo) break; const part = Math.min(taxable, hi) - lo; out.push({ from: lo, to: Math.min(taxable, hi), rate: b.rate, tax: part * b.rate }); lo = hi; }
  return out;
}

export interface InsResult { base: number; baseSi: number; baseUi: number; emp: InsRates & { total: number }; co: InsRates & { total: number } }
/** BH bắt buộc: sàn = lương tối thiểu vùng; trần BHXH/BHYT = 20 × mức tham chiếu; trần BHTN = 20 × lương tối thiểu vùng */
export function insurance(rawBase: number, region: number, s: PayrollSettingsData): InsResult {
  const min = s.regionMin[String(region)] ?? s.regionMin['1'];
  const base = Math.max(rawBase, min);
  const baseSi = Math.min(base, s.capMultiplier * s.refSalary);
  const baseUi = Math.min(base, s.capMultiplier * min);
  const e = { bhxh: R(baseSi * s.empRates.bhxh), bhyt: R(baseSi * s.empRates.bhyt), bhtn: R(baseUi * s.empRates.bhtn) };
  const c = { bhxh: R(baseSi * s.coRates.bhxh), bhyt: R(baseSi * s.coRates.bhyt), bhtn: R(baseUi * s.coRates.bhtn) };
  return { base, baseSi, baseUi, emp: { ...e, total: e.bhxh + e.bhyt + e.bhtn }, co: { ...c, total: c.bhxh + c.bhyt + c.bhtn } };
}

export interface AllowanceIn { name: string; amount: number; taxable: boolean; taxFreeCap: number | null; insurance: boolean; prorate: boolean; lostIfLateOver: number | null }
export interface OtIn { date: string; minutes: number; rate: number; dayType: 'thuong' | 'nghi' | 'le' }
export interface AdjustmentIn { type: 'thuong' | 'khau_tru' | 'truy_linh' | 'tam_ung'; amount: number; taxable: boolean; note: string }
export interface PayInput {
  payType: 'thang' | 'gio'; baseSalary: number; hourlyRate: number;
  congChuan: number; congThucTe: number; workedHours: number; paidHolidayHours?: number;
  allowances: AllowanceIn[]; ot: OtIn[]; adjustments: AdjustmentIn[];
  insuranceSalary: number | null; insuranceOn: boolean; region: number;
  dependents: number; lateCount: number; lateMinutes: number;
  /** Ngày nghỉ có lương (phép năm, việc riêng) đã gộp trong congThucTe — chỉ để hiển thị */
  paidLeaveDays?: number; unpaidLeaveDays?: number; congTacDays?: number;
}
export interface PayLine { group: 'cong' | 'thu_nhap' | 'bao_hiem' | 'thue' | 'khau_tru' | 'tong'; label: string; detail?: string; amount: number }
export interface PayResult {
  cong_chuan: number; cong_thuc_te: number; luong_theo_cong: number; phu_cap: number; tang_ca: number; thuong: number; khau_tru_khac: number;
  gross: number; bhxh: number; bhyt: number; bhtn: number; bh_nld: number; bh_cty: number; bh_cty_detail: InsRates; ins_base: number;
  mien_thue: number; thu_nhap_chiu_thue: number; giam_tru_ban_than: number; so_npt: number; giam_tru_npt: number; thu_nhap_tinh_thue: number;
  thue_tncn: number; tam_ung: number; thuc_nhan: number; ot_hourly: number; lines: PayLine[];
}

const money = (n: number) => R(n).toLocaleString('vi-VN');
const num = (n: number) => (Math.round(n * 100) / 100).toLocaleString('vi-VN');
const pct = (r: number) => (Math.round(r * 1000) / 10).toLocaleString('vi-VN') + '%';

export function computePay(i: PayInput, s: PayrollSettingsData): PayResult {
  const L: PayLine[] = [];
  const cc = Math.max(0, i.congChuan), ct = Math.max(0, i.congThucTe);
  const ratio = cc > 0 ? Math.min(1, ct / cc) : 0;
  L.push({ group: 'cong', label: 'Công chuẩn', detail: 'Số ngày có ca trong tháng (ca ≤ 5 giờ tính ½)', amount: cc });
  L.push({ group: 'cong', label: 'Công thực tế', detail: 'Ngày đủ công + ½ ngày thiếu chấm + ngày lễ có ca' + (i.paidLeaveDays ? ' + nghỉ phép có lương' : '') + (i.congTacDays ? ' + công tác' : ''), amount: ct });
  if (i.paidLeaveDays) L.push({ group: 'cong', label: 'Nghỉ phép có lương', detail: 'Phép năm, việc riêng có lương (đã tính trong công thực tế)', amount: i.paidLeaveDays });
  if (i.congTacDays) L.push({ group: 'cong', label: 'Công tác', detail: 'Tính như ngày đi làm (đã tính trong công thực tế)', amount: i.congTacDays });
  if (i.unpaidLeaveDays) L.push({ group: 'cong', label: 'Nghỉ không lương', detail: 'Không lương / ốm / thai sản (BHXH chi trả ốm, thai sản) — không tính công', amount: i.unpaidLeaveDays });

  // 1) Lương theo công / theo giờ
  let luong: number;
  if (i.payType === 'gio') {
    const h = i.workedHours + (i.paidHolidayHours || 0);
    luong = R(i.hourlyRate * h);
    L.push({ group: 'thu_nhap', label: 'Lương theo giờ', detail: `${money(i.hourlyRate)} đ/giờ × ${num(i.workedHours)} giờ làm${i.paidHolidayHours ? ` + ${num(i.paidHolidayHours)} giờ lễ hưởng lương` : ''}`, amount: luong });
  } else {
    luong = cc > 0 ? R(i.baseSalary * ct / cc) : 0;
    L.push({ group: 'thu_nhap', label: 'Lương theo công', detail: `${money(i.baseSalary)} ÷ ${num(cc)} công chuẩn × ${num(ct)} công thực tế`, amount: luong });
  }

  // 2) Phụ cấp
  let phuCap = 0, mienPc = 0;
  for (const a of i.allowances) {
    let amt = a.amount; let why = '';
    if (a.lostIfLateOver != null && i.lateCount > a.lostIfLateOver) { amt = 0; why = `mất do đi trễ ${i.lateCount} lần (> ${a.lostIfLateOver})`; }
    else if (a.prorate) { amt = R(a.amount * ratio); why = `${money(a.amount)} × ${num(ct)}/${num(cc)} công`; }
    else why = 'cố định';
    phuCap += amt;
    let free = 0;
    if (!a.taxable) free = a.taxFreeCap != null ? Math.min(amt, a.taxFreeCap) : amt;
    mienPc += free;
    L.push({ group: 'thu_nhap', label: a.name, detail: why + (free ? ` · miễn thuế ${money(free)}${a.taxFreeCap != null ? ` (trần ${money(a.taxFreeCap)})` : ''}` : ' · chịu thuế'), amount: amt });
  }

  // 3) Tăng ca (đã duyệt)
  const otHourly = i.payType === 'gio' ? i.hourlyRate : (cc > 0 ? i.baseSalary / cc / s.hoursPerDay : 0);
  let tangCa = 0, mienOt = 0;
  const byRate = new Map<number, { minutes: number; dayType: string }>();
  for (const o of i.ot) { const k = byRate.get(o.rate) || { minutes: 0, dayType: o.dayType }; k.minutes += o.minutes; byRate.set(o.rate, k); }
  for (const [rate, g] of [...byRate.entries()].sort((a, b) => a[0] - b[0])) {
    const pay = R(otHourly * rate * g.minutes / 60);
    const free = s.ot.taxExempt === 'full' ? pay : R(pay * (rate - 1) / rate);
    tangCa += pay; mienOt += free;
    const lbl = g.dayType === 'le' ? 'ngày lễ' : g.dayType === 'nghi' ? 'ngày nghỉ' : 'ngày thường';
    L.push({ group: 'thu_nhap', label: `Tăng ca ${lbl} ${Math.round(rate * 100)}%`, detail: `${num(g.minutes / 60)} giờ × ${money(otHourly)} đ/giờ${i.payType === 'thang' ? ` (= ${money(i.baseSalary)} ÷ ${num(cc)} ÷ ${s.hoursPerDay})` : ''} × ${Math.round(rate * 100)}% · miễn thuế ${money(free)}`, amount: pay });
  }

  // 4) Điều chỉnh: thưởng / truy lĩnh cộng vào thu nhập; khấu trừ / tạm ứng trừ sau thuế
  let thuong = 0, mienAdj = 0, khauTru = 0, tamUng = 0;
  for (const a of i.adjustments) {
    const amt = R(a.amount);
    if (a.type === 'thuong' || a.type === 'truy_linh') { thuong += amt; if (!a.taxable) mienAdj += amt;
      L.push({ group: 'thu_nhap', label: (a.type === 'thuong' ? 'Thưởng' : 'Truy lĩnh') + (a.note ? ': ' + a.note : ''), detail: a.taxable ? 'chịu thuế' : 'không chịu thuế', amount: amt }); }
    else if (a.type === 'khau_tru') { khauTru += amt; L.push({ group: 'khau_tru', label: 'Khấu trừ' + (a.note ? ': ' + a.note : ''), amount: -amt }); }
    else { tamUng += amt; L.push({ group: 'khau_tru', label: 'Tạm ứng' + (a.note ? ': ' + a.note : ''), amount: -amt }); }
  }
  // phạt đi trễ (tuỳ công ty)
  let phat = 0;
  if (s.latePenalty.mode === 'per_minute' && s.latePenalty.amount > 0) phat = R(i.lateMinutes * s.latePenalty.amount);
  if (s.latePenalty.mode === 'per_time' && s.latePenalty.amount > 0) phat = R(i.lateCount * s.latePenalty.amount);
  if (phat) { khauTru += phat; L.push({ group: 'khau_tru', label: 'Phạt đi trễ', detail: s.latePenalty.mode === 'per_minute' ? `${i.lateMinutes} phút × ${money(s.latePenalty.amount)} đ` : `${i.lateCount} lần × ${money(s.latePenalty.amount)} đ`, amount: -phat }); }

  const gross = luong + phuCap + tangCa + thuong;
  L.push({ group: 'tong', label: 'Tổng thu nhập (gross)', detail: 'Lương + phụ cấp + tăng ca + thưởng', amount: gross });

  // 5) Bảo hiểm
  const contractual = i.baseSalary + i.allowances.filter((a) => a.insurance).reduce((t, a) => t + a.amount, 0);
  let bh: InsResult | null = null;
  if (i.insuranceOn) {
    const raw = i.insuranceSalary != null ? i.insuranceSalary : (i.payType === 'gio' ? 0 : contractual);
    bh = insurance(raw, i.region, s);
    const capSi = s.capMultiplier * s.refSalary, capUi = s.capMultiplier * (s.regionMin[String(i.region)] ?? 0);
    L.push({ group: 'bao_hiem', label: 'Lương đóng bảo hiểm', detail: `${i.insuranceSalary != null ? 'theo hồ sơ' : 'lương cơ bản + phụ cấp tính BH'} ${money(raw)}${bh.base !== raw ? ` → sàn vùng ${i.region}: ${money(bh.base)}` : ''}${bh.baseSi < bh.base ? ` · BHXH/BHYT tính trên trần ${money(capSi)}` : ''}${bh.baseUi < bh.base ? ` · BHTN tính trên trần ${money(capUi)}` : ''}`, amount: bh.base });
    L.push({ group: 'bao_hiem', label: `BHXH (${pct(s.empRates.bhxh)})`, detail: `${money(bh.baseSi)} × ${pct(s.empRates.bhxh)}`, amount: -bh.emp.bhxh });
    L.push({ group: 'bao_hiem', label: `BHYT (${pct(s.empRates.bhyt)})`, detail: `${money(bh.baseSi)} × ${pct(s.empRates.bhyt)}`, amount: -bh.emp.bhyt });
    L.push({ group: 'bao_hiem', label: `BHTN (${pct(s.empRates.bhtn)})`, detail: `${money(bh.baseUi)} × ${pct(s.empRates.bhtn)}`, amount: -bh.emp.bhtn });
  } else L.push({ group: 'bao_hiem', label: 'Không đóng bảo hiểm', detail: 'Thử việc / thời vụ dưới 1 tháng hoặc đã chọn không đóng', amount: 0 });
  const bhN = bh?.emp.total ?? 0;

  // 6) Thuế TNCN
  const mien = mienPc + mienOt + mienAdj;
  const tnct = Math.max(0, gross - mien);
  const gtBan = s.selfDeduction, gtNpt = i.dependents * s.dependentDeduction;
  const tntt = Math.max(0, tnct - bhN - gtBan - gtNpt);
  const thue = pitMonthly(tntt, s.pitBrackets);
  L.push({ group: 'thue', label: 'Thu nhập chịu thuế', detail: `${money(gross)} − ${money(mien)} miễn thuế (phụ cấp ${money(mienPc)}, tăng ca ${money(mienOt)}${mienAdj ? `, khác ${money(mienAdj)}` : ''})`, amount: tnct });
  L.push({ group: 'thue', label: 'Giảm trừ bản thân', amount: -gtBan });
  L.push({ group: 'thue', label: `Giảm trừ ${i.dependents} người phụ thuộc`, detail: `${i.dependents} × ${money(s.dependentDeduction)}`, amount: -gtNpt });
  L.push({ group: 'thue', label: 'Bảo hiểm NLĐ đóng', amount: -bhN });
  L.push({ group: 'thue', label: 'Thu nhập tính thuế', detail: `max(0, ${money(tnct)} − ${money(bhN)} − ${money(gtBan)} − ${money(gtNpt)})`, amount: tntt });
  L.push({ group: 'thue', label: 'Thuế TNCN', detail: pitSteps(tntt, s.pitBrackets).map((x) => `${pct(x.rate)} × ${money(x.to - x.from)}`).join(' + ') || 'không phải nộp', amount: -thue });

  const net = gross - bhN - thue - khauTru - tamUng;
  L.push({ group: 'tong', label: 'Thực nhận', detail: 'Gross − BH NLĐ − thuế TNCN − khấu trừ − tạm ứng', amount: net });

  return { cong_chuan: cc, cong_thuc_te: ct, luong_theo_cong: luong, phu_cap: phuCap, tang_ca: tangCa, thuong, khau_tru_khac: khauTru,
    gross, bhxh: bh?.emp.bhxh ?? 0, bhyt: bh?.emp.bhyt ?? 0, bhtn: bh?.emp.bhtn ?? 0, bh_nld: bhN, bh_cty: bh?.co.total ?? 0,
    bh_cty_detail: bh ? { bhxh: bh.co.bhxh, bhyt: bh.co.bhyt, bhtn: bh.co.bhtn } : { bhxh: 0, bhyt: 0, bhtn: 0 }, ins_base: bh?.base ?? 0,
    mien_thue: mien, thu_nhap_chiu_thue: tnct, giam_tru_ban_than: gtBan, so_npt: i.dependents, giam_tru_npt: gtNpt, thu_nhap_tinh_thue: tntt,
    thue_tncn: thue, tam_ung: tamUng, thuc_nhan: net, ot_hourly: R(otHourly), lines: L };
}

/** Phân loại ngày cho hệ số tăng ca */
export function otRateFor(date: string, scheduled: boolean, holidays: Set<string>, s: PayrollSettingsData): { rate: number; dayType: 'thuong' | 'nghi' | 'le' } {
  if (holidays.has(date)) return { rate: s.ot.holiday, dayType: 'le' };
  const wd = new Date(date + 'T00:00:00Z').getUTCDay();
  if (!scheduled || s.weekendDays.includes(wd)) return { rate: s.ot.weekend, dayType: 'nghi' };
  return { rate: s.ot.weekday, dayType: 'thuong' };
}

/** Số phút tăng ca của 1 ngày từ giờ vào/ra (phút tính từ 00:00 ngày công). shift = null → làm ngày không có ca: cả thời gian làm là tăng ca. */
export function otMinutesOfDay(shift: { start: string; end: string; breakMin: number; overnight: boolean } | null, inMin: number | null, outMin: number | null, s: PayrollSettingsData, wholeDay = false): number {
  if (inMin == null || outMin == null || outMin <= inMin) return 0;
  if (!shift || wholeDay) { const span = outMin - inMin; const brk = shift ? shift.breakMin : (span > 300 ? 60 : 0); return Math.max(0, span - brk); }
  const [sh, sm] = shift.start.split(':').map(Number); const [eh, em] = shift.end.split(':').map(Number);
  const st = sh * 60 + sm; let en = eh * 60 + em; if (shift.overnight) en += 1440;
  let m = Math.max(0, outMin - en);
  if (s.ot.countBeforeShift) m += Math.max(0, st - inMin);
  return m;
}

/** Giờ làm thực tế cho nhân viên lương giờ: giới hạn trong khung ca, trừ giờ nghỉ giữa ca */
export function workedHoursOfDay(shift: { start: string; end: string; breakMin: number; overnight: boolean }, inMin: number | null, outMin: number | null): number {
  if (inMin == null || outMin == null) return 0;
  const [sh, sm] = shift.start.split(':').map(Number); const [eh, em] = shift.end.split(':').map(Number);
  const st = sh * 60 + sm; let en = eh * 60 + em; if (shift.overnight) en += 1440;
  const span = Math.min(outMin, en) - Math.max(inMin, st); if (span <= 0) return 0;
  const brk = span > (en - st) / 2 ? shift.breakMin : 0;
  return Math.max(0, span - brk) / 60;
}
export const shiftHours = (shift: { start: string; end: string; breakMin: number; overnight: boolean }) => {
  const [sh, sm] = shift.start.split(':').map(Number); const [eh, em] = shift.end.split(':').map(Number);
  let en = eh * 60 + em; const st = sh * 60 + sm; if (shift.overnight || en <= st) en += 1440; return Math.max(0, en - st - shift.breakMin) / 60;
};

/** Nhóm các dòng tính lương thành các mục của phiếu lương (app nhân viên + bản in):
    Ngày công → Thu nhập (tổng gross) → Bảo hiểm → Thuế TNCN → Khấu trừ → THỰC NHẬN */
export interface PayslipSection { key: 'cong' | 'thu_nhap' | 'bao_hiem' | 'thue' | 'khau_tru' | 'thuc_nhan'; title: string; unit: 'cong' | 'money'; lines: PayLine[]; total: { label: string; amount: number } | null }
export function payslipSections(lines: PayLine[]): PayslipSection[] {
  const g = (k: PayLine['group']) => lines.filter((l) => l.group === k);
  const tong = g('tong'); const gross = tong.find((l) => !/^Thực nhận/i.test(l.label)) ?? null; const net = tong.find((l) => /^Thực nhận/i.test(l.label)) ?? tong[tong.length - 1] ?? null;
  const bh = g('bao_hiem'); const thue = g('thue'); const kt = g('khau_tru');
  const tax = thue.find((l) => l.label === 'Thuế TNCN');
  return [
    { key: 'cong', title: 'Ngày công', unit: 'cong', lines: g('cong'), total: null },
    { key: 'thu_nhap', title: 'Thu nhập', unit: 'money', lines: g('thu_nhap'), total: gross ? { label: 'Tổng thu nhập', amount: gross.amount } : null },
    { key: 'bao_hiem', title: 'Bảo hiểm (người lao động đóng)', unit: 'money', lines: bh, total: { label: 'Tổng bảo hiểm', amount: bh.filter((l) => l.amount < 0).reduce((t, l) => t + l.amount, 0) } },
    { key: 'thue', title: 'Thuế TNCN', unit: 'money', lines: thue.filter((l) => l !== tax), total: { label: 'Thuế TNCN phải nộp', amount: tax?.amount ?? 0 } },
    { key: 'khau_tru', title: 'Khấu trừ', unit: 'money', lines: kt, total: { label: 'Tổng khấu trừ', amount: kt.reduce((t, l) => t + l.amount, 0) } },
    { key: 'thuc_nhan', title: 'THỰC NHẬN', unit: 'money', lines: [], total: { label: 'Thực nhận', amount: net?.amount ?? 0 } },
  ];
}

export const PAY_TYPE_LABEL = { thang: 'Lương tháng', gio: 'Lương giờ' } as const;
export const RUN_STATUS_LABEL = { nhap: 'Nháp', chot: 'Đã chốt', da_tra: 'Đã trả' } as const;
export const ADJ_TYPE_LABEL = { thuong: 'Thưởng', khau_tru: 'Khấu trừ', truy_linh: 'Truy lĩnh', tam_ung: 'Tạm ứng' } as const;
export const OT_STATUS_LABEL = { pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Từ chối' } as const;

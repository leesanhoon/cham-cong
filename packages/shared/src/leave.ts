/* Nghỉ phép & giải trình chấm công — hàm thuần dùng chung cho API, web, app và test.
   Nguồn luật: Bộ luật Lao động 2019 Điều 113 (nghỉ hằng năm), 114 (tăng theo thâm niên), 115 (việc riêng);
   Nghị định 145/2020/NĐ-CP Điều 66 (làm chưa đủ 12 tháng). Chi tiết: docs/nghi-phep.md */

export interface LeaveSettingsData {
  /** Số ngày phép năm cơ bản (Điều 113: 12 ngày với công việc điều kiện bình thường) */
  baseDays: number;
  /** Cho chuyển phép còn lại sang năm sau */
  carryOver: boolean;
  /** Hạn dùng phép chuyển sang (MM-DD của năm sau) */
  carryExpiry: string;
  /** Cho nghỉ vượt số phép còn lại (âm phép) */
  allowNegative: boolean;
  /** Giải trình chấm công: chỉ cho ngày trong N ngày gần nhất */
  explainWindowDays: number;
  /** Số giải trình quên chấm / lỗi thiết bị mỗi tháng; vượt vẫn gửi được nhưng bị đánh dấu */
  explainMonthlyLimit: number;
}
export const DEFAULT_LEAVE_SETTINGS: LeaveSettingsData = { baseDays: 12, carryOver: true, carryExpiry: '03-31', allowNegative: false, explainWindowDays: 7, explainMonthlyLimit: 3 };
export const mergeLeaveSettings = (d: Partial<LeaveSettingsData> | null | undefined): LeaveSettingsData => ({ ...DEFAULT_LEAVE_SETTINGS, ...(d || {}) });


/** Ký hiệu trên bảng công */
export const LEAVE_CELLS = ['P', 'R', 'KL', 'Ô', 'TS', 'CT'] as const;
export type LeaveCell = (typeof LEAVE_CELLS)[number];
export const LEAVE_CELL_LABEL: Record<LeaveCell, string> = { P: 'Phép năm', R: 'Việc riêng có lương', KL: 'Không lương', 'Ô': 'Nghỉ ốm (BHXH trả)', TS: 'Thai sản', CT: 'Công tác' };

export interface LeaveTypeDef { key: string; name: string; cell: LeaveCell; paid: boolean; usesBalance: boolean; countsAsWork: boolean; requiresDocument: boolean; maxDaysPerRequest: number | null; color: string; sortOrder: number; note: string }
/** Loại nghỉ mặc định (mỗi công ty có bảng riêng, sửa được) */
export const DEFAULT_LEAVE_TYPES: LeaveTypeDef[] = [
  { key: 'phep_nam', name: 'Phép năm', cell: 'P', paid: true, usesBalance: true, countsAsWork: false, requiresDocument: false, maxDaysPerRequest: null, color: '#0f766e', sortOrder: 1, note: 'Điều 113, 114 BLLĐ 2019' },
  { key: 'ket_hon', name: 'Việc riêng: bản thân kết hôn', cell: 'R', paid: true, usesBalance: false, countsAsWork: false, requiresDocument: false, maxDaysPerRequest: 3, color: '#7c3aed', sortOrder: 2, note: 'Điều 115 khoản 1a: 03 ngày' },
  { key: 'con_ket_hon', name: 'Việc riêng: con kết hôn', cell: 'R', paid: true, usesBalance: false, countsAsWork: false, requiresDocument: false, maxDaysPerRequest: 1, color: '#7c3aed', sortOrder: 3, note: 'Điều 115 khoản 1b: 01 ngày' },
  { key: 'tang', name: 'Việc riêng: tang (cha/mẹ/vợ/chồng/con)', cell: 'R', paid: true, usesBalance: false, countsAsWork: false, requiresDocument: false, maxDaysPerRequest: 3, color: '#475467', sortOrder: 4, note: 'Điều 115 khoản 1c: 03 ngày' },
  { key: 'khong_luong', name: 'Nghỉ không lương', cell: 'KL', paid: false, usesBalance: false, countsAsWork: false, requiresDocument: false, maxDaysPerRequest: null, color: '#b45309', sortOrder: 5, note: 'Điều 115 khoản 2, 3' },
  { key: 'om', name: 'Nghỉ ốm', cell: 'Ô', paid: false, usesBalance: false, countsAsWork: false, requiresDocument: true, maxDaysPerRequest: null, color: '#dc2626', sortOrder: 6, note: 'BHXH chi trả theo Luật BHXH; công ty không trả lương ngày nghỉ' },
  { key: 'thai_san', name: 'Thai sản', cell: 'TS', paid: false, usesBalance: false, countsAsWork: false, requiresDocument: true, maxDaysPerRequest: null, color: '#db2777', sortOrder: 7, note: 'BHXH chi trả chế độ thai sản' },
  { key: 'cong_tac', name: 'Công tác', cell: 'CT', paid: true, usesBalance: false, countsAsWork: true, requiresDocument: false, maxDaysPerRequest: null, color: '#2563eb', sortOrder: 8, note: 'Tính như ngày đi làm' },
];


export const LEAVE_PARTS = ['full', 'am', 'pm'] as const;
export type LeavePart = (typeof LEAVE_PARTS)[number];
export const LEAVE_PART_LABEL: Record<LeavePart, string> = { full: 'Cả ngày', am: 'Buổi sáng', pm: 'Buổi chiều' };

export const EXPLAIN_TYPES = ['quen_vao', 'quen_ra', 'tre_som', 'loi_thiet_bi'] as const;
export type ExplainType = (typeof EXPLAIN_TYPES)[number];
export const EXPLAIN_TYPE_LABEL: Record<ExplainType, string> = { quen_vao: 'Quên chấm vào', quen_ra: 'Quên chấm ra', tre_som: 'Đi trễ / về sớm có lý do', loi_thiet_bi: 'Lỗi thiết bị / không chấm được' };
/** Loại tính vào giới hạn "quên chấm" mỗi tháng */
export const EXPLAIN_LIMITED: ExplainType[] = ['quen_vao', 'quen_ra', 'loi_thiet_bi'];

export const REQ_STATUS_LABEL = { pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Từ chối', cancelled: 'Đã huỷ' } as const;
export type ReqStatus = keyof typeof REQ_STATUS_LABEL;

// ================= SỐ NGÀY PHÉP =================
const r05 = (n: number) => Math.floor(n * 2 + 1e-9) / 2;   // làm tròn XUỐNG tới 0,5 ngày

/** Số năm làm việc trọn vẹn tính đến ngày `at` */
export function fullYears(joinedAt: string, at: string): number {
  const [jy, jm, jd] = joinedAt.split('-').map(Number); const [y, m, d] = at.split('-').map(Number);
  let n = y - jy; if (m < jm || (m === jm && d < jd)) n--; return Math.max(0, n);
}

/**
 * Số ngày phép năm được hưởng trong `year`.
 * - Cơ bản `baseDays` (Điều 113 khoản 1a: 12 ngày) + 1 ngày cho mỗi đủ 5 năm làm việc (Điều 114), thâm niên tính đến 31/12 của năm.
 * - Năm vào làm (chưa đủ 12 tháng — Điều 113 khoản 2, NĐ 145/2020 Điều 66): (cơ bản + thâm niên) / 12 × số tháng làm việc thực tế;
 *   tháng vào làm được tính là 1 tháng nếu vào từ ngày 15 trở về trước (xấp xỉ quy tắc "≥ 50% ngày làm việc của tháng"); kết quả làm tròn xuống 0,5 ngày.
 * - Chưa có ngày vào làm: hưởng đủ cả năm.
 */
export function annualEntitlement(joinedAt: string | null | undefined, year: number, baseDays = DEFAULT_LEAVE_SETTINGS.baseDays): { days: number; base: number; seniority: number; months: number; prorated: boolean } {
  if (!joinedAt) return { days: baseDays, base: baseDays, seniority: 0, months: 12, prorated: false };
  const jy = Number(joinedAt.slice(0, 4));
  if (jy > year) return { days: 0, base: baseDays, seniority: 0, months: 0, prorated: true };
  const seniority = Math.floor(fullYears(joinedAt, `${year}-12-31`) / 5);
  const full = baseDays + seniority;
  if (jy < year) return { days: full, base: baseDays, seniority, months: 12, prorated: false };
  const jm = Number(joinedAt.slice(5, 7)), jd = Number(joinedAt.slice(8, 10));
  const months = 12 - jm + (jd <= 15 ? 1 : 0);
  return { days: r05((full * months) / 12), base: baseDays, seniority, months, prorated: months < 12 };
}

/** Ngày nghỉ phép năm đã dùng / đang chờ: mỗi ngày nghỉ với trọng số (1 / 0,5) */
export interface LeaveDayUse { date: string; w: number; status: 'approved' | 'pending' }
export interface LeaveBalance {
  year: number; entitlement: number; base: number; seniority: number; months: number; prorated: boolean;
  carried: number; carriedUsable: number; carriedExpired: number; carryExpiry: string | null;
  adjustments: number; used: number; pending: number; remaining: number;
}

/**
 * Số dư phép năm của `year`, xét tại ngày `asOf` (để biết phần phép chuyển sang đã hết hạn chưa).
 * Phép năm trước còn lại được chuyển sang (nếu bật), chỉ dùng cho ngày nghỉ đến hết `carryExpiry` của năm này;
 * ngày nghỉ trước hạn dùng phép chuyển sang trước. Quá hạn mà chưa dùng hết thì phần đó mất.
 */
export function leaveBalance(o: { joinedAt: string | null | undefined; year: number; asOf: string; settings: LeaveSettingsData; uses: LeaveDayUse[]; adjustments: { year: number; days: number }[] }): LeaveBalance {
  const s = o.settings;
  const startYear = Math.max(o.year - 1, o.joinedAt ? Number(o.joinedAt.slice(0, 4)) : o.year - 1);   // chỉ chuyển phép từ năm liền trước
  let carried = 0; let out: LeaveBalance | null = null;
  for (let y = startYear; y <= o.year; y++) {
    const ent = annualEntitlement(o.joinedAt, y, s.baseDays);
    const adj = o.adjustments.filter((a) => a.year === y).reduce((t, a) => t + a.days, 0);
    const mine = o.uses.filter((u) => u.date.startsWith(y + '-'));
    const used = mine.filter((u) => u.status === 'approved').reduce((t, u) => t + u.w, 0);
    const pending = mine.filter((u) => u.status === 'pending').reduce((t, u) => t + u.w, 0);
    const exp = s.carryOver && carried > 0 ? `${y}-${s.carryExpiry}` : null;
    const beforeExp = exp ? mine.filter((u) => u.date <= exp).reduce((t, u) => t + u.w, 0) : 0;   // gồm cả đơn chờ duyệt trước hạn
    const carriedUsed = Math.min(carried, beforeExp);
    const asOf = y < o.year ? `${y}-12-31` : o.asOf;
    const expired = exp && asOf > exp ? carried - carriedUsed : 0;
    const carriedUsable = carried - expired;
    const remaining = ent.days + carriedUsable + adj - used - pending;
    out = { year: y, entitlement: ent.days, base: ent.base, seniority: ent.seniority, months: ent.months, prorated: ent.prorated, carried, carriedUsable, carriedExpired: expired, carryExpiry: exp,
      adjustments: adj, used, pending, remaining };
    // sang năm sau: phần còn lại (không tính phần chuyển sang đã hết hạn / sẽ hết hạn)
    const leftover = ent.days + adj + carriedUsed - used - pending;
    carried = s.carryOver ? Math.max(0, leftover) : 0;
  }
  return out!;
}

/** Trọng số ngày nghỉ: ca ≤ 5 giờ tính ½ công (khớp công chuẩn); nghỉ nửa buổi = ½ của ngày đó */
export const leaveWeight = (shiftFull: number, part: LeavePart) => (part === 'full' ? shiftFull : shiftFull / 2);

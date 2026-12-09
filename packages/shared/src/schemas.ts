import { z } from 'zod';

export const ROLES = ['admin', 'manager', 'staff'] as const;
export type Role = (typeof ROLES)[number];
export const PUNCH_STATUS = ['ok', 'pending', 'approved', 'rejected'] as const;
export type PunchStatus = (typeof PUNCH_STATUS)[number];

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Giờ dạng HH:MM');
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày dạng YYYY-MM-DD');
export const phoneVN = z.string().transform((s) => s.replace(/\D/g, '')).transform((s) => (s.length === 9 ? '0' + s : s))
  .refine((s) => /^0\d{9}$/.test(s), 'SĐT phải có 10 số, bắt đầu bằng 0');
export const tenantCode = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, 'Mã công ty 3–20 ký tự, chữ không dấu hoặc số');

export const loginAdminSchema = z.object({ tenantCode, login: z.string().trim().min(3), password: z.string().min(1) });
export const activateSchema = z.object({ tenantCode, phone: phoneVN, activationCode: z.string().trim().length(6), newPassword: z.string().min(6, 'Mật khẩu ít nhất 6 ký tự') });
export const loginAppSchema = z.object({ tenantCode, phone: phoneVN, password: z.string().min(1) });
export const loginOwnerSchema = z.object({ email: z.string().email(), password: z.string().min(1) });
export const changePasswordSchema = z.object({ oldPassword: z.string().min(1), newPassword: z.string().min(6, 'Mật khẩu ít nhất 6 ký tự') });

export const employeeSchema = z.object({
  code: z.string().trim().min(1, 'Thiếu mã NV').max(20),
  name: z.string().trim().min(1, 'Thiếu họ tên').max(100),
  gender: z.enum(['Nam', 'Nữ']).default('Nam'),
  dob: ymd.nullable().optional(),
  phone: phoneVN,
  email: z.union([z.literal(''), z.string().trim().email('Email sai')]).nullable().optional(),
  departmentId: z.string().uuid(),
  branchId: z.string().uuid(),
  title: z.string().trim().max(100).default('Nhân viên'),
  joinedAt: ymd.nullable().optional(),
  status: z.enum(['active', 'off']).default('active'),
  role: z.enum(ROLES).default('staff'),
  defaultShiftId: z.string().uuid().nullable().optional(),
  daysOff: z.array(z.number().int().min(0).max(6)).default([0]),
});
export type EmployeeInput = z.infer<typeof employeeSchema>;

export const departmentSchema = z.object({ name: z.string().trim().min(1).max(100), parentId: z.string().uuid().nullable().optional(), headId: z.string().uuid().nullable().optional() });
export const branchSchema = z.object({
  name: z.string().trim().min(1).max(100), address: z.string().trim().max(250).default(''),
  lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), radiusM: z.number().int().min(20).max(2000).default(100),
  wifi: z.array(z.object({ ssid: z.string().trim().min(1), bssid: z.string().trim().default('') })).default([]),
  region: z.number().int().min(1).max(4).optional(),
});
export const shiftSchema = z.object({
  code: z.string().trim().toUpperCase().min(1).max(6), name: z.string().trim().min(1).max(60),
  start: hhmm, end: hhmm, breakMin: z.number().int().min(0).max(240).default(60), graceMin: z.number().int().min(0).max(120).default(5),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#0f766e'),
});
export const scheduleSetSchema = z.object({ items: z.array(z.object({ employeeId: z.string().uuid(), date: ymd, shiftId: z.string().uuid().nullable() })).min(1).max(5000) });
export const punchSchema = z.object({
  type: z.enum(['in', 'out']),
  lat: z.number().nullable().optional(), lng: z.number().nullable().optional(), accuracy: z.number().nullable().optional(),
  mocked: z.boolean().default(false),
  wifiSsid: z.string().nullable().optional(), wifiBssid: z.string().nullable().optional(),
  note: z.string().trim().max(300).optional(),
  clientAt: z.string().datetime().optional(),   // giờ bấm trên máy (khi gửi chậm)
  offline: z.boolean().default(false),
});
export const reviewSchema = z.object({ ids: z.array(z.string().uuid()).min(1).max(500), action: z.enum(['approve', 'reject']), reason: z.string().trim().max(300).optional() });
export const tenantCreateSchema = z.object({
  name: z.string().trim().min(2), code: tenantCode, plan: z.enum(['trial', 'standard', 'business']).default('trial'),
  adminName: z.string().trim().min(2), adminPhone: phoneVN, adminEmail: z.union([z.literal(''), z.string().email()]).optional(),
});

// ---------- Hồ sơ nhân sự ----------
/** '' → null; undefined giữ nguyên (để PATCH không xoá trường không gửi) */
const blankNull = <T>(v: T | '' | null | undefined): T | null | undefined => (v === undefined ? undefined : v === '' || v == null ? null : v);
const ymdOpt = z.union([z.literal(''), ymd]).nullable().optional().transform(blankNull);
const ym = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Tháng dạng YYYY-MM');
const txt = (max: number) => z.string().trim().max(max).nullable().optional().transform(blankNull);
export const DOC_TYPES = ['cccd', 'hop_dong', 'bang_cap', 'suc_khoe', 'so_bhxh', 'so_yeu_ly_lich', 'khac'] as const;
export const DOC_TYPE_LABEL: Record<(typeof DOC_TYPES)[number], string> = { cccd: 'CCCD', hop_dong: 'Hợp đồng', bang_cap: 'Bằng cấp', suc_khoe: 'Giấy khám sức khoẻ', so_bhxh: 'Sổ BHXH', so_yeu_ly_lich: 'Sơ yếu lý lịch', khac: 'Khác' };
export const CONTRACT_TYPES = ['thu_viec', 'xac_dinh', 'khong_xac_dinh', 'thoi_vu'] as const;
export const CONTRACT_TYPE_LABEL: Record<(typeof CONTRACT_TYPES)[number], string> = { thu_viec: 'Thử việc', xac_dinh: 'Xác định thời hạn', khong_xac_dinh: 'Không xác định thời hạn', thoi_vu: 'Thời vụ' };
export const RELATIONS = ['con', 'vo_chong', 'cha_me', 'khac'] as const;
export const RELATION_LABEL: Record<(typeof RELATIONS)[number], string> = { con: 'Con', vo_chong: 'Vợ/chồng', cha_me: 'Cha/mẹ', khac: 'Khác' };

/** Trường thuế / BHXH / ngân hàng của nhân viên (chỉ admin) */
export const employeeHrSchema = z.object({
  idNumber: z.union([z.literal(''), z.string().trim().regex(/^\d{9}$|^\d{12}$/, 'CCCD 12 số (hoặc CMND 9 số)')]).nullable().optional().transform(blankNull),
  taxCode: z.union([z.literal(''), z.string().trim().regex(/^\d{10}(-\d{3})?$|^\d{12}$/, 'MST 10, 13 (dạng 10-3) hoặc 12 số')]).nullable().optional().transform(blankNull),
  siNumber: z.union([z.literal(''), z.string().trim().regex(/^\d{10}$/, 'Số sổ BHXH 10 số')]).nullable().optional().transform(blankNull),
  bankName: txt(100),
  bankAccount: z.union([z.literal(''), z.string().trim().regex(/^[0-9A-Za-z]{4,30}$/, 'Số tài khoản chỉ gồm chữ/số')]).nullable().optional().transform(blankNull),
  bankHolder: txt(100),
});
export const documentSchema = z.object({
  type: z.enum(DOC_TYPES), title: z.string().trim().min(1, 'Thiếu tên giấy tờ').max(200), number: txt(50),
  issuedAt: ymdOpt, expiresAt: ymdOpt, note: z.string().trim().max(500).default(''),
});
export const contractSchema = z.object({
  type: z.enum(CONTRACT_TYPES), number: z.string().trim().max(50).default(''), startDate: ymd, endDate: ymdOpt,
  note: z.string().trim().max(500).default(''), documentId: z.string().uuid().nullable().optional(),
}).refine((c) => !c.endDate || c.endDate >= c.startDate, { message: 'Ngày kết thúc phải sau ngày bắt đầu', path: ['endDate'] })
  .refine((c) => c.type === 'khong_xac_dinh' || !!c.endDate, { message: 'Hợp đồng có thời hạn cần ngày kết thúc', path: ['endDate'] });
export const dependentSchema = z.object({
  name: z.string().trim().min(1, 'Thiếu họ tên').max(100), relation: z.enum(RELATIONS), dob: ymdOpt, taxCode: txt(20), idNumber: txt(20),
  fromMonth: ym, toMonth: z.union([z.literal(''), ym]).nullable().optional().transform(blankNull),
  note: z.string().trim().max(500).default(''), documentId: z.string().uuid().nullable().optional(),
}).refine((d) => !d.toMonth || d.toMonth >= d.fromMonth, { message: 'Tháng kết thúc phải sau tháng bắt đầu', path: ['toMonth'] });

// ---------- Tính lương ----------
const money = z.number().int('Số tiền phải là số nguyên (đồng)').min(0).max(2_000_000_000);
const ymOnly = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Tháng dạng YYYY-MM');
export const salaryProfileSchema = z.object({
  effectiveFrom: ymd, payType: z.enum(['thang', 'gio']), baseSalary: money.default(0), hourlyRate: money.default(0),
  insuranceSalary: money.nullable().optional(), insuranceMode: z.enum(['auto', 'yes', 'no']).default('auto'), note: z.string().trim().max(300).default(''),
}).refine((x) => (x.payType === 'thang' ? x.baseSalary > 0 : x.hourlyRate > 0), { message: 'Cần nhập lương cơ bản (lương tháng) hoặc lương giờ', path: ['baseSalary'] });
export const allowanceTypeSchema = z.object({
  name: z.string().trim().min(1).max(80), taxable: z.boolean().default(true), taxFreeCap: money.nullable().optional(), insurance: z.boolean().default(false),
  prorate: z.boolean().default(false), lostIfLateOver: z.number().int().min(0).max(31).nullable().optional(), sortOrder: z.number().int().default(0), archived: z.boolean().optional(),
});
export const employeeAllowanceSchema = z.object({
  allowanceTypeId: z.string().uuid(), amount: money, effectiveFrom: ymd, effectiveTo: z.union([z.literal(''), ymd]).nullable().optional().transform((v) => (v ? v : null)), note: z.string().trim().max(300).default(''),
}).refine((x) => !x.effectiveTo || x.effectiveTo >= x.effectiveFrom, { message: 'Ngày kết thúc phải sau ngày bắt đầu', path: ['effectiveTo'] });
export const holidaySchema = z.object({ date: ymd, name: z.string().trim().min(1).max(100), paid: z.boolean().default(true) });
export const payrollSettingsSchema = z.object({
  effectiveFrom: ymd,
  data: z.object({
    pitBrackets: z.array(z.object({ upTo: money.nullable(), rate: z.number().min(0).max(1) })).min(1).max(10),
    selfDeduction: money, dependentDeduction: money,
    empRates: z.object({ bhxh: z.number().min(0).max(1), bhyt: z.number().min(0).max(1), bhtn: z.number().min(0).max(1) }),
    coRates: z.object({ bhxh: z.number().min(0).max(1), bhyt: z.number().min(0).max(1), bhtn: z.number().min(0).max(1) }),
    refSalary: money, capMultiplier: z.number().min(1).max(100),
    regionMin: z.object({ '1': money, '2': money, '3': money, '4': money }),
    hoursPerDay: z.number().min(1).max(24), weekendDays: z.array(z.number().int().min(0).max(6)).max(7),
    ot: z.object({ thresholdMin: z.number().int().min(0).max(600), weekday: z.number().min(1).max(10), weekend: z.number().min(1).max(10), holiday: z.number().min(1).max(10), countBeforeShift: z.boolean(), taxExempt: z.enum(['premium', 'full']) }),
    latePenalty: z.object({ mode: z.enum(['none', 'per_minute', 'per_time']), amount: money }),
    staffPayslips: z.boolean(),
  }).partial(),
});
export const payrollRunSchema = z.object({ month: ymOnly });
export const adjustmentSchema = z.object({
  employeeId: z.string().uuid(), type: z.enum(['thuong', 'khau_tru', 'truy_linh', 'tam_ung']), amount: money.refine((n) => n > 0, 'Số tiền phải > 0'),
  taxable: z.boolean().default(true), note: z.string().trim().max(200).default(''),
});
export const otReviewSchema = z.object({ ids: z.array(z.string().uuid()).min(1).max(500), action: z.enum(['approve', 'reject']), minutes: z.number().int().min(0).max(1440).optional(), reason: z.string().trim().max(300).optional() });
export const otScanSchema = z.object({ month: ymOnly });
export const unlockSchema = z.object({ reason: z.string().trim().min(3, 'Cần ghi lý do mở khoá').max(300) });

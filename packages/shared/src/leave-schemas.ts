/* Zod schema cho nghỉ phép & giải trình (tách riêng để app di động dùng leave.ts không cần zod) */
import { z } from 'zod';
import { EXPLAIN_TYPES, LEAVE_CELLS, LEAVE_PARTS } from './leave';

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày dạng YYYY-MM-DD');
const hm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Giờ dạng HH:MM');

export const leaveSettingsSchema = z.object({
  baseDays: z.number().min(0).max(60), carryOver: z.boolean(), carryExpiry: z.string().regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, 'Hạn dạng MM-DD'),
  allowNegative: z.boolean(), explainWindowDays: z.number().int().min(1).max(60), explainMonthlyLimit: z.number().int().min(0).max(31),
}).partial();

export const leaveTypeSchema = z.object({
  name: z.string().trim().min(1).max(100), cell: z.enum(LEAVE_CELLS), paid: z.boolean(), usesBalance: z.boolean(), countsAsWork: z.boolean(), requiresDocument: z.boolean(),
  maxDaysPerRequest: z.number().min(0.5).max(366).nullable(), color: z.string().regex(/^#[0-9a-f]{6}$/i).default('#0f766e'), sortOrder: z.number().int().default(0), note: z.string().trim().max(300).default(''), archived: z.boolean().optional(),
});

export const leaveRequestSchema = z.object({
  leaveTypeId: z.string().uuid(), fromDate: ymd, toDate: ymd, part: z.enum(LEAVE_PARTS).default('full'), reason: z.string().trim().max(500).default(''),
}).refine((x) => x.toDate >= x.fromDate, { message: 'Ngày kết thúc phải sau ngày bắt đầu', path: ['toDate'] })
  .refine((x) => x.part === 'full' || x.fromDate === x.toDate, { message: 'Nghỉ nửa ngày chỉ chọn 1 ngày', path: ['part'] });

export const leaveRequestAdminSchema = z.object({ employeeId: z.string().uuid(), approve: z.boolean().default(false) });

export const leaveReviewSchema = z.object({ ids: z.array(z.string().uuid()).min(1).max(500), action: z.enum(['approve', 'reject']), reason: z.string().trim().max(300).optional() });

export const leaveAdjustSchema = z.object({ year: z.number().int().min(2000).max(2100), days: z.number().min(-60).max(60).refine((d) => d !== 0 && Math.round(d * 2) === d * 2, 'Số ngày khác 0, bước 0,5'), reason: z.string().trim().min(3, 'Cần ghi lý do').max(300) });

export const explanationSchema = z.object({ workDate: ymd, type: z.enum(EXPLAIN_TYPES), inTime: hm.nullable().optional(), outTime: hm.nullable().optional(), reason: z.string().trim().min(3, 'Cần ghi lý do').max(500) })
  .refine((x) => x.type !== 'quen_vao' || !!x.inTime, { message: 'Cần giờ vào đề xuất', path: ['inTime'] })
  .refine((x) => x.type !== 'quen_ra' || !!x.outTime, { message: 'Cần giờ ra đề xuất', path: ['outTime'] })
  .refine((x) => x.type !== 'loi_thiet_bi' || (!!x.inTime && !!x.outTime), { message: 'Cần cả giờ vào và giờ ra', path: ['outTime'] });

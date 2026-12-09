import type { DayCode } from '@cc/shared';

export type Role = 'admin' | 'manager' | 'staff';

export interface Tenant { id: string; code: string; name: string; plan?: string }
export interface Me { id: string; code: string; name: string; role: Role; title: string; departmentId: string; branchId: string; color: string }

export interface Department { id: string; name: string; parentId: string | null; headId: string | null; sortOrder: number; employees: number }
export interface Wifi { ssid: string; bssid: string }
export interface Branch { id: string; name: string; address: string; lat: number; lng: number; radiusM: number; wifi: Wifi[]; employees: number }
export interface Shift { id: string; code: string; name: string; start: string; end: string; breakMin: number; graceMin: number; overnight: boolean; color: string }

export interface Employee {
  id: string; code: string; name: string; gender: 'Nam' | 'Nữ'; dob: string | null; phone: string; email: string | null;
  departmentId: string; branchId: string; title: string; joinedAt: string | null; status: 'active' | 'off'; role: Role;
  appActivatedAt: string | null; defaultShiftId: string | null; daysOff: number[]; color: string; activationCode?: string | null;
  // chỉ admin nhận được
  idNumber?: string | null; taxCode?: string | null; siNumber?: string | null; bankName?: string | null; bankAccount?: string | null; bankHolder?: string | null;
}

export type DocType = 'cccd' | 'hop_dong' | 'bang_cap' | 'suc_khoe' | 'so_bhxh' | 'so_yeu_ly_lich' | 'khac';
export interface EmpDocument { id: string; employeeId: string; type: DocType; title: string; number: string | null; issuedAt: string | null; expiresAt: string | null; note: string;
  hasFile: boolean; mime: string | null; size: number | null; originalName: string | null; createdAt: string }
export type ContractType = 'thu_viec' | 'xac_dinh' | 'khong_xac_dinh' | 'thoi_vu';
export interface Contract { id: string; employeeId: string; type: ContractType; number: string; startDate: string; endDate: string | null; note: string; documentId: string | null; createdAt: string }
export type Relation = 'con' | 'vo_chong' | 'cha_me' | 'khac';
export interface Dependent { id: string; employeeId: string; name: string; relation: Relation; dob: string | null; taxCode: string | null; idNumber: string | null; fromMonth: string; toMonth: string | null; note: string; documentId: string | null }
type ExpEmp = { id: string; code: string; name: string; color: string; departmentId: string; title: string };
export interface Expiring { today: string; days: number; contracts: (Contract & { employee: ExpEmp; daysLeft: number; expired: boolean })[]; documents: (EmpDocument & { employee: ExpEmp; daysLeft: number; expired: boolean })[] }

export interface EmpLite { id: string; code: string; name: string; departmentId: string; color: string }

export interface Punch {
  id: string; employeeId: string; workDate: string; type: 'in' | 'out'; at: string; time: string; shiftId: string | null; branchId: string;
  distanceM: number | null; accuracy: number | null; lat: number | null; lng: number | null; wifiSsid: string | null;
  method: 'gps' | 'wifi' | 'none'; status: 'ok' | 'pending' | 'approved' | 'rejected'; note: string; offline: boolean; hasPhoto: boolean; source?: 'app' | 'giai_trinh';
  reviewReason: string | null; reviewedAt: string | null;
  employee?: EmpLite; branch?: Branch;
}

export interface DayLeave { cell: string; part: 'full' | 'am' | 'pm'; paid: boolean; countsAsWork: boolean; name: string }
export interface DaySummary { code: DayCode; work: number; late: number; early: number; inMin: number | null; outMin: number | null; pending: boolean; leave?: DayLeave | null; leavePaid?: number; leaveUnpaid?: number; excused?: boolean }
export interface TsDay extends DaySummary { date: string; shiftId: string | null }
export interface Totals { work: number; lateCount: number; lateMin: number; earlyMin: number; absent: number; missing: number; pending: number; leavePaid: number; leaveUnpaid: number; congTac: number }
export interface Timesheet { month: string; dates: string[]; shifts: Shift[]; employees: (EmpLite & { days: TsDay[]; totals: Totals })[] }

export interface Dashboard {
  today: string; employees: number; scheduled: number; onTime: number; late: number;
  notYet: (EmpLite & { shift: Shift | null })[]; pending: number; week: { date: string; on: number; total: number }[];
  latest: (Punch & { employee?: EmpLite & { title?: string } })[];
  onLeave: (EmpLite & { leave: DayLeave })[]; leavePending: number; explainPending: number;
}

export interface ScheduleResp { dates: string[]; employees: { id: string; code: string; name: string; departmentId: string; defaultShiftId: string | null; daysOff: number[]; days: { shiftId: string | null; manual: boolean }[] }[] }

export interface AuditRow { id: string; at: string; actorName: string; action: string; detail: Record<string, unknown> }

export interface OwnerTenant { id: string; code: string; name: string; plan: 'trial' | 'standard' | 'business'; status: 'active' | 'locked'; contactName: string | null; contactPhone: string | null; createdAt: string; employees: number }

export interface ImportRow { row: number; code: string; name: string; phone: string; errors: string[]; action: 'create' | 'update'; raw: Record<string, unknown> }
export interface ImportSummary { total: number; valid: number; invalid: number; create: number; update: number }

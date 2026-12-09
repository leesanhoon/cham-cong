import { Platform } from 'react-native';
import { API_URL } from './config';

export interface Shift { id: string; code: string; name: string; start: string; end: string; breakMin: number; graceMin: number; overnight: boolean; color: string }
export interface Branch { id: string; name: string; lat: number; lng: number; radiusM: number }
export type PunchStatus = 'ok' | 'pending' | 'approved' | 'rejected';
export interface Punch {
  id: string; employeeId: string; workDate: string; type: 'in' | 'out'; at: string; time: string; shiftId: string | null; branchId: string | null;
  distanceM: number | null; accuracy: number | null; lat: number | null; lng: number | null; wifiSsid: string | null; method: 'gps' | 'wifi' | 'none';
  status: PunchStatus; note: string; offline: boolean; hasPhoto: boolean; reviewReason: string | null; reviewedAt: string | null;
}
export type DayCode = 'ok' | 'late' | 'absent' | 'noout' | 'noin' | 'working' | 'notyet' | 'pending' | 'off' | 'future' | 'extra' | 'leave';
export interface DayLeave { cell: string; part: 'full' | 'am' | 'pm'; paid: boolean; countsAsWork: boolean; name: string }
export interface DaySummary { code: DayCode; work: number; late: number; early: number; inMin: number | null; outMin: number | null; pending: boolean; leave?: DayLeave | null; excused?: boolean }
export interface Today {
  serverTime: string; workDate: string; shift: Shift | null; branch: Branch | null; next: 'in' | 'out' | 'done';
  summary: DaySummary; punches: Punch[]; pending: number; rejected: Punch[];
}
export interface Totals { work: number; lateCount: number; lateMin: number; earlyMin: number; absent: number; missing: number; pending: number }
export interface MonthData { days: (DaySummary & { date: string; shiftId: string | null })[]; totals: Totals; punches: Punch[] }
export interface Session { token: string; user: { id: string; name: string; role: string; code: string }; tenant: { id: string; code: string; name: string } }
export interface MeInfo { kind: 'emp'; tenant: { id: string; code: string; name: string; plan: string }; user: { id: string; code: string; name: string; role: string; title: string; departmentId: string; branchId: string; color: string } }
export interface PunchData {
  type: 'in' | 'out'; lat: number | null; lng: number | null; accuracy: number | null; mocked: boolean;
  wifiSsid: string | null; wifiBssid: string | null; note?: string; offline?: boolean; clientAt?: string;
}
export interface PayLine { group: 'cong' | 'thu_nhap' | 'bao_hiem' | 'thue' | 'khau_tru' | 'tong'; label: string; detail?: string; amount: number }
export interface PayslipRow { runId: string; month: string; status: 'chot' | 'da_tra'; thucNhan: number; gross: number; paidAt: string | null; lockedAt: string | null }
export interface Payslip {
  runId: string; month: string; status: 'chot' | 'da_tra'; lockedAt: string | null; paidAt: string | null; company: string;
  employee: { code: string; name: string; title: string; department: string; branch: string; bankName: string | null; bankAccount: string | null };
  payType: 'thang' | 'gio'; insurance: { on: boolean; why: string } | null; attendance: { congChuan: number; congThucTe: number; workedHours: number; lateCount: number; lateMinutes: number; earlyMinutes: number } | null; dependents: number;
  congChuan: number; congThucTe: number; gross: number; bhNld: number; thueTncn: number; khauTruKhac: number; tamUng: number; thucNhan: number;
  lines: PayLine[]; adjustments: { type: string; amount: number; taxable: boolean; note: string }[];
}
export type ReqStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export interface LeaveType { id: string; key: string; name: string; cell: string; paid: boolean; usesBalance: boolean; countsAsWork: boolean; requiresDocument: boolean; maxDaysPerRequest: number | null; color: string; note: string }
export interface LeaveRequest {
  id: string; leaveTypeId: string; fromDate: string; toDate: string; part: 'full' | 'am' | 'pm'; partLabel: string; days: number; reason: string; status: ReqStatus;
  hasFile: boolean; reviewReason: string | null; reviewedAt: string | null; createdAt: string; type?: LeaveType;
}
export type ExplainType = 'quen_vao' | 'quen_ra' | 'tre_som' | 'loi_thiet_bi';
export interface Explanation { id: string; workDate: string; type: ExplainType; typeLabel: string; inTime: string | null; outTime: string | null; reason: string; status: ReqStatus; overLimit: boolean; reviewReason: string | null; createdAt: string }
export interface LeaveBalance { year: number; entitlement: number; base: number; seniority: number; months: number; prorated: boolean; carried: number; carriedUsable: number; carriedExpired: number; carryExpiry: string | null; adjustments: number; used: number; pending: number; remaining: number }
export interface MyLeave {
  year: number; today: string; balance: LeaveBalance; types: LeaveType[]; requests: LeaveRequest[]; explanations: Explanation[];
  settings: { explainWindowDays: number; explainMonthlyLimit: number; allowNegative: boolean }; explainUsedThisMonth: number;
}
export interface LeaveInput { leaveTypeId: string; fromDate: string; toDate: string; part: 'full' | 'am' | 'pm'; reason: string }
export interface ExplainInput { workDate: string; type: ExplainType; inTime?: string | null; outTime?: string | null; reason: string }
export interface PunchResult { punch: Punch; message: string; inZone: boolean; distance: number | null; wifiMatched: boolean }

/** Lỗi trả về từ API (có status) */
export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string, public body?: any) { super(message); }
}
/** Không kết nối được máy chủ (mất mạng / timeout) */
export class NetworkError extends Error {
  constructor() { super('Không có mạng hoặc không kết nối được máy chủ'); }
}

let token: string | null = null;
let onUnauthorized: (() => void) | null = null;
export const setToken = (t: string | null) => { token = t; };
export const photoUrl = (punchId: string) => `${API_URL}/punches/${punchId}/photo?token=${encodeURIComponent(token || '')}`;
export const setUnauthorizedHandler = (fn: (() => void) | null) => { onUnauthorized = fn; };

async function request<T>(method: string, path: string, body?: unknown, timeoutMs = 15000): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  let payload: any;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(API_URL + path, { method, headers, body: payload, signal: ctrl.signal });
  } catch {
    throw new NetworkError();
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    if (res.status === 401 && token && !path.startsWith('/auth/app/')) onUnauthorized?.();
    // Máy chủ trung gian (proxy) báo lỗi 502/503/504 khi backend không tới được → coi như mất mạng
    if (res.status >= 502 && res.status <= 504) throw new NetworkError();
    const msg = data && typeof data === 'object' ? (Array.isArray(data.message) ? data.message.join(', ') : data.message) : null;
    throw new ApiError(res.status, msg || 'Lỗi máy chủ (' + res.status + ')', data?.code, data);
  }
  return data as T;
}

export const api = {
  activate: (b: { tenantCode: string; phone: string; activationCode: string; newPassword: string }) => request<Session>('POST', '/auth/app/activate', b),
  login: (b: { tenantCode: string; phone: string; password: string }) => request<Session>('POST', '/auth/app/login', b),
  me: () => request<MeInfo>('GET', '/auth/me'),
  changePassword: (b: { oldPassword: string; newPassword: string }) => request<{ ok: boolean }>('POST', '/auth/password', b),
  today: () => request<Today>('GET', '/me/today'),
  schedule: (from: string, days = 14) => request<{ date: string; shift: Shift | null }[]>('GET', `/me/schedule?from=${from}&days=${days}`),
  month: (month: string) => request<MonthData>('GET', `/me/month?month=${month}`),
  payslips: () => request<PayslipRow[]>('GET', '/me/payslips'),
  payslip: (month: string) => request<Payslip>('GET', `/me/payslips/${month}`),
  async punch(data: PunchData, photoUri: string): Promise<PunchResult> {
    const fd = new FormData();
    fd.append('data', JSON.stringify(data));
    if (Platform.OS === 'web') {
      const blob = await (await fetch(photoUri)).blob();
      fd.append('photo', blob, 'selfie.jpg');
    } else {
      fd.append('photo', { uri: photoUri, name: 'selfie.jpg', type: 'image/jpeg' } as any);
    }
    return request<PunchResult>('POST', '/me/punch', fd, 30000);
  },
  myLeave: () => request<MyLeave>('GET', '/me/leave'),
  leavePreview: (from: string, to: string, part: string) => request<{ dates: { date: string; w: number }[]; days: number }>('GET', `/leave/preview?from=${from}&to=${to}&part=${part}`),
  /** Đơn nghỉ: kèm ảnh giấy tờ (không bắt buộc) qua multipart field "file" */
  async createLeave(b: LeaveInput, photo?: { uri: string; mime?: string | null; name?: string | null } | null): Promise<LeaveRequest> {
    if (!photo) return request<LeaveRequest>('POST', '/me/leave', b);
    const fd = new FormData();
    fd.append('data', JSON.stringify(b));
    const mime = photo.mime || 'image/jpeg';
    const name = photo.name || 'giay-to.' + (mime.split('/')[1] || 'jpg');
    if (Platform.OS === 'web') fd.append('file', await (await fetch(photo.uri)).blob(), name);
    else fd.append('file', { uri: photo.uri, name, type: mime } as any);
    return request<LeaveRequest>('POST', '/me/leave', fd, 30000);
  },
  cancelLeave: (id: string) => request<LeaveRequest>('POST', `/me/leave/${id}/cancel`),
  createExplanation: (b: ExplainInput) => request<Explanation>('POST', '/me/explanations', b),
  cancelExplanation: (id: string) => request<Explanation>('POST', `/me/explanations/${id}/cancel`),
};

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

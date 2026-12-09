// Việt Nam không có giờ mùa hè: múi giờ cố định UTC+7.
export const TZ_OFFSET_MIN = 7 * 60;
const pad = (n: number) => String(n).padStart(2, '0');

/** Ngày địa phương (YYYY-MM-DD) của một thời điểm. */
export function localDate(at: Date): string {
  const d = new Date(at.getTime() + TZ_OFFSET_MIN * 60000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
/** Giờ địa phương HH:MM. */
export function localTime(at: Date): string {
  const d = new Date(at.getTime() + TZ_OFFSET_MIN * 60000);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}
/** Số phút từ 00:00 ngày `date` (giờ địa phương) đến `at`; có thể > 1440 với ca qua đêm. */
export function minutesFromDate(date: string, at: Date): number {
  const start = Date.parse(date + 'T00:00:00+07:00');
  return Math.round((at.getTime() - start) / 60000);
}
export const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export const fromMin = (m: number) => { m = ((m % 1440) + 1440) % 1440; return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; };
export function addDays(date: string, n: number): string {
  const d = new Date(date + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** 0 = Chủ nhật … 6 = Thứ bảy */
export const weekday = (date: string) => new Date(date + 'T00:00:00Z').getUTCDay();
export function monthDays(month: string): string[] {
  const [y, m] = month.split('-').map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${pad(i + 1)}`);
}
/** Khoảng cách (mét) giữa 2 toạ độ. */
export function distanceM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000, r = (x: number) => (x * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}
export const normBssid = (s?: string | null) => (s || '').trim().toLowerCase().replace(/-/g, ':');

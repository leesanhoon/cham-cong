// Giờ Việt Nam (UTC+7 cố định), đồng bộ theo giờ máy chủ
export { addDays, distanceM, localDate, localTime, toMin } from '@cc/shared/src/time';
export { DAY_CODE_LABEL, DAY_CODE_CELL } from '@cc/shared/src/attendance';

const pad = (n: number) => String(n).padStart(2, '0');
let offsetMs = 0;
/** Ghi nhận giờ máy chủ để đồng hồ hiển thị đúng dù máy lệch giờ. */
export function syncServerTime(serverIso: string) {
  const t = Date.parse(serverIso);
  if (!isNaN(t)) offsetMs = t - Date.now();
}
export const serverNow = () => new Date(Date.now() + offsetMs);
export const clockOffsetMs = () => offsetMs;

const vn = (d: Date) => new Date(d.getTime() + 7 * 3600000);
export const hhmm = (d: Date) => { const x = vn(d); return pad(x.getUTCHours()) + ':' + pad(x.getUTCMinutes()); };
export const hhmmss = (d: Date) => { const x = vn(d); return hhmm(d) + ':' + pad(x.getUTCSeconds()); };
export const ymd = (d: Date) => { const x = vn(d); return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`; };
export const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
export const WD_LONG = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
export const weekdayOf = (date: string) => new Date(date + 'T00:00:00Z').getUTCDay();
export const fmtDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
export const fmtDM = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
export const fmtM = (m: number) => (m >= 1000 ? (m / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' km' : Math.round(m).toLocaleString('vi-VN') + ' m');

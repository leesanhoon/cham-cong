'use client';
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { DAY_CODE_CELL, DAY_CODE_LABEL } from '@cc/shared';
import type { DayCode } from '@cc/shared';

export const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
export const WD_FULL = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
export const fmtDate = (d?: string | null) => { if (!d) return ''; const [y, m, dd] = d.slice(0, 10).split('-'); return `${dd}/${m}/${y}`; };
export const wdOf = (d: string) => new Date(d + 'T00:00:00Z').getUTCDay();
export const fmtDateTime = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 7 * 3600000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
};
export const ROLE_LABEL: Record<string, string> = { admin: 'Admin', manager: 'Quản lý', staff: 'Nhân viên' };
export const PLAN_LABEL: Record<string, string> = { trial: 'Dùng thử', standard: 'Tiêu chuẩn', business: 'Doanh nghiệp' };

/** Nhãn + màu badge cho mã ngày công (nhãn lấy từ @cc/shared) */
const CODE_KIND: Record<DayCode, string> = { ok: 'ok', late: 'warn', absent: 'bad', noout: 'warn', noin: 'warn', working: 'info', notyet: 'bad', pending: 'info', off: '', future: '', extra: 'info', leave: 'brand' };
export const codeLabel = (c: DayCode) => DAY_CODE_LABEL[c];
export const codeKind = (c: DayCode) => CODE_KIND[c];
const CELL_CLASS: Record<DayCode, string> = { ok: 'c-ok', late: 'c-late', absent: 'c-absent', noout: 'c-half', noin: 'c-half', working: 'c-ok', notyet: 'c-absent', pending: 'c-pending', off: 'c-off', future: '', extra: 'c-pending', leave: 'c-leave' };
export const cellOf = (c: DayCode): [string, string] => [DAY_CODE_CELL[c], CELL_CLASS[c]];
/** Ô bảng công có nghỉ phép: P/R/KL/Ô/TS/CT (nửa ngày: ½P…) */
export const cellOfDay = (d: { code: DayCode; leave?: { cell: string; part: string; paid: boolean; countsAsWork: boolean } | null }): [string, string] =>
  d.leave ? [(d.leave.part === 'full' ? '' : '½') + d.leave.cell, d.leave.paid || d.leave.countsAsWork ? 'c-leave' : 'c-leave-u'] : cellOf(d.code);

export const PUNCH_STATUS: Record<string, [string, string]> = { ok: ['Hợp lệ', 'ok'], pending: ['Chờ duyệt', 'info'], approved: ['Đã duyệt (ngoài vùng)', 'ok'], rejected: ['Đã từ chối', 'bad'] };
export const METHOD_LABEL: Record<string, string> = { gps: 'GPS trong vùng', wifi: 'Wifi công ty', none: 'Ngoài vùng' };

const initials = (n: string) => { const p = n.trim().split(/\s+/); return (p[p.length - 2]?.[0] || '') + (p[p.length - 1]?.[0] || ''); };
export function Avatar({ e, size = 34 }: { e: { name: string; color?: string | null }; size?: number }) {
  return <span className="avatar" style={{ background: `color-mix(in srgb, ${e.color || '#0f766e'} 78%, #000)`, width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.38)) }}>{initials(e.name)}</span>;
}

export function Spinner({ text = 'Đang tải…' }: { text?: string }) { return <div className="loading"><span className="spin" /> {text}</div>; }
export function ErrorBox({ error, retry }: { error: string; retry?: () => void }) {
  return <div className="err-box row between"><span>{error}</span>{retry && <button className="btn sm" onClick={retry}>Thử lại</button>}</div>;
}

/* ---------- Toast ---------- */
type ToastKind = '' | 'ok' | 'bad';
interface ToastCtx { toast: (msg: string, kind?: ToastKind) => void }
const TCtx = createContext<ToastCtx>({ toast: () => {} });
export const useToast = () => useContext(TCtx).toast;
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; msg: string; kind: ToastKind }[]>([]);
  const seq = useRef(0);
  const toast = useCallback((msg: string, kind: ToastKind = '') => {
    const id = ++seq.current; setItems((x) => [...x, { id, msg, kind }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), kind === 'bad' ? 4500 : 2800);
  }, []);
  return <TCtx.Provider value={{ toast }}>{children}<div className="toast-wrap">{items.map((t) => <div key={t.id} className={'toast ' + t.kind}>{t.msg}</div>)}</div></TCtx.Provider>;
}

/* ---------- Drawer & Dialog ---------- */
export function Drawer({ open, title, onClose, children, footer, wide }: { open: boolean; title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const [shown, setShown] = useState(false);
  useEffect(() => { if (open) { const r = requestAnimationFrame(() => setShown(true)); return () => cancelAnimationFrame(r); } setShown(false); }, [open]);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [open, onClose]);
  if (!open) return null;
  return <>
    <div className="overlay show" onClick={onClose} />
    <aside className={'drawer' + (shown ? ' show' : '') + (wide ? ' wide' : '')} role="dialog" aria-label={typeof title === 'string' ? title : undefined}>
      <header><h3 style={{ margin: 0 }}>{title}</h3><button className="btn ghost sm" onClick={onClose} aria-label="Đóng">✕</button></header>
      <div className="body">{children}</div>
      {footer && <footer>{footer}</footer>}
    </aside>
  </>;
}

export function Dialog({ open, title, onClose, children, actions }: { open: boolean; title: ReactNode; onClose: () => void; children?: ReactNode; actions?: ReactNode }) {
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [open, onClose]);
  if (!open) return null;
  return <>
    <div className="overlay show" style={{ zIndex: 59 }} onClick={onClose} />
    <div className="dialog show" role="dialog"><h3>{title}</h3><div>{children}</div><div className="actions">{actions}</div></div>
  </>;
}

/** Hộp xác nhận dạng promise: const ok = await confirm({...}) */
interface ConfirmOpts { title: string; body?: ReactNode; ok?: string; danger?: boolean; cancel?: string | null }
const CCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(CCtx);
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [st, setSt] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setSt({ ...o, resolve })), []);
  const close = (v: boolean) => { st?.resolve(v); setSt(null); };
  return <CCtx.Provider value={confirm}>{children}
    <Dialog open={!!st} title={st?.title} onClose={() => close(false)} actions={<>
      {st?.cancel !== null && <button className="btn" onClick={() => close(false)}>{st?.cancel || 'Huỷ'}</button>}
      <button className={'btn ' + (st?.danger ? 'danger' : 'primary')} onClick={() => close(true)} autoFocus>{st?.ok || 'Đồng ý'}</button></>}>
      {st?.body}
    </Dialog>
  </CCtx.Provider>;
}

/* ---------- Bản đồ cách điệu (không cần dịch vụ bản đồ ngoài) ---------- */
export function MiniMap({ radius, dist, w = 320, h = 200 }: { radius: number; dist?: number | null; w?: number; h?: number }) {
  const d = Math.max(0, dist ?? 0);
  const cx = w / 2, cy = h / 2; const maxShow = Math.max(radius * 2.2, d * 1.25, 50); const scale = (Math.min(w, h) / 2 - 14) / maxShow;
  const rr = radius * scale; const ang = ((d * 37) % 360) * Math.PI / 180; const px = cx + Math.cos(ang) * d * scale, py = cy + Math.sin(ang) * d * scale; const inside = d <= radius;
  const roads = [0, 1, 2, 3, 4].map((i) => <path key={i} d={`M0 ${30 + i * 42} L${w} ${10 + i * 48}`} stroke="#fff" strokeWidth={i % 2 ? 6 : 10} />);
  return <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ borderRadius: 10, display: 'block', background: '#e9efe6' }}>
    <rect width={w} height={h} fill="#eef2ea" />{roads}<path d={`M${w * 0.62} 0 L${w * 0.5} ${h}`} stroke="#fff" strokeWidth={9} />
    <rect x={w * 0.08} y={h * 0.62} width={60} height={40} rx={4} fill="#dce6d4" /><rect x={w * 0.72} y={h * 0.12} width={70} height={46} rx={4} fill="#d6e2ee" />
    <circle cx={cx} cy={cy} r={rr} fill="rgba(15,118,110,.14)" stroke="#0f766e" strokeWidth={2} strokeDasharray="5 4" />
    <rect x={cx - 7} y={cy - 7} width={14} height={14} rx={3} fill="#0f766e" /><text x={cx} y={cy + 22} textAnchor="middle" fontSize={12} fontWeight={700} fill="#0f766e">Công ty</text>
    {dist != null && <><line x1={cx} y1={cy} x2={px} y2={py} stroke={inside ? '#16a34a' : '#dc2626'} strokeWidth={1.5} strokeDasharray="3 3" />
      <circle cx={px} cy={py} r={9} fill={inside ? '#16a34a' : '#dc2626'} stroke="#fff" strokeWidth={3} /></>}
    <text x={8} y={h - 8} fontSize={12} fill="#344054">Bán kính cho phép {radius} m{dist != null ? ` · cách ${d.toLocaleString('vi')} m` : ''}</text>
  </svg>;
}

/** Link mở bản đồ thật (OpenStreetMap) cho toạ độ */
export const osmLink = (lat: number, lng: number) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=18/${lat}/${lng}`;

/* ---------- hook tải dữ liệu đơn giản ---------- */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true; setLoading(true); setError(null);
    fn().then((d) => { if (alive) { setData(d); setLoading(false); } }).catch((e) => { if (alive) { setError(e?.message || 'Lỗi'); setLoading(false); } });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, loading, reload: () => setTick((t) => t + 1), setData };
}

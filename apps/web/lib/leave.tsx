'use client';
/* Nghỉ phép: kiểu dữ liệu + thành phần dùng chung (trang Đơn từ, tab "Nghỉ phép" trong hồ sơ nhân viên) */
import { useState } from 'react';
import { api, authUrl } from './api';
import { useAdmin } from './admin';
import { Dialog, fmtDate, fmtDateTime, Spinner, useLoad, useToast, ErrorBox } from './ui';

export interface LeaveType { id: string; key: string | null; name: string; cell: string; paid: boolean; usesBalance: boolean; countsAsWork: boolean; requiresDocument: boolean; maxDaysPerRequest: number | null; color: string; sortOrder: number; note: string; archived: boolean }
export interface Balance { year: number; entitlement: number; base: number; seniority: number; months: number; prorated: boolean; carried: number; carriedUsable: number; carriedExpired: number; carryExpiry: string | null; adjustments: number; used: number; pending: number; remaining: number }
export interface EmpMini { id: string; code: string; name: string; departmentId: string; color: string }
export interface LeaveReq {
  id: string; employeeId: string; leaveTypeId: string; fromDate: string; toDate: string; part: 'full' | 'am' | 'pm'; partLabel: string; days: number; dates: { date: string; w: number }[];
  reason: string; status: 'pending' | 'approved' | 'rejected' | 'cancelled'; hasFile: boolean; mime: string | null; originalName: string | null; reviewedAt: string | null; reviewReason: string | null; cancelledAt: string | null; createdAt: string;
  employee?: EmpMini; type?: LeaveType; remaining?: number | null; locked?: boolean; self?: boolean;
}
export interface Explanation {
  id: string; employeeId: string; workDate: string; type: string; typeLabel: string; inTime: string | null; outTime: string | null; reason: string; status: LeaveReq['status']; overLimit: boolean;
  reviewedAt: string | null; reviewReason: string | null; createdAt: string; employee?: EmpMini; self?: boolean; punches?: { type: string; time: string; source: string; status: string }[];
}
export const ST: Record<string, [string, string]> = { pending: ['Chờ duyệt', 'warn'], approved: ['Đã duyệt', 'ok'], rejected: ['Từ chối', 'bad'], cancelled: ['Đã huỷ', ''] };
export const range = (r: { fromDate: string; toDate: string; part: string }) => r.fromDate === r.toDate ? fmtDate(r.fromDate) + (r.part === 'am' ? ' · sáng' : r.part === 'pm' ? ' · chiều' : '') : `${fmtDate(r.fromDate)} → ${fmtDate(r.toDate)}`;
export const num = (n: number) => (Math.round(n * 10) / 10).toLocaleString('vi-VN');
export const fileUrl = (id: string) => authUrl(`/leave/requests/${id}/file`);

export function TypeChip({ t }: { t?: LeaveType }) {
  if (!t) return null;
  return <span className="chip" style={{ background: t.color }} title={t.name}>{t.cell}</span>;
}

export function BalanceGrid({ b }: { b: Balance }) {
  return <div className="bal">
    <div><span>Được hưởng {b.year}</span><b>{num(b.entitlement)}</b><span>{b.prorated ? `${b.months} tháng làm việc` : `${b.base} + ${b.seniority} thâm niên`}</span></div>
    <div><span>Chuyển từ năm trước</span><b>{num(b.carriedUsable)}</b><span>{b.carryExpiry ? `hạn ${fmtDate(b.carryExpiry)}` : '—'}{b.carriedExpired ? ` · mất ${num(b.carriedExpired)}` : ''}</span></div>
    <div><span>Điều chỉnh</span><b>{b.adjustments > 0 ? '+' : ''}{num(b.adjustments)}</b><span>cộng/trừ tay</span></div>
    <div><span>Đã nghỉ · chờ duyệt</span><b>{num(b.used)} · {num(b.pending)}</b><span>ngày</span></div>
    <div style={{ background: '#e6f4f1' }}><span>Còn lại</span><b style={{ color: b.remaining < 0 ? 'var(--bad)' : 'var(--ok)' }}>{num(b.remaining)}</b><span>ngày phép năm</span></div>
  </div>;
}

export function AdjustDialog({ emp, year, onClose, onDone }: { emp: { id: string; name: string } | null; year: number; onClose: () => void; onDone: () => void }) {
  const toast = useToast(); const [days, setDays] = useState(''); const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false);
  const ok = Number(days) !== 0 && Number.isFinite(Number(days)) && Math.round(Number(days) * 2) === Number(days) * 2 && reason.trim().length >= 3;
  return <Dialog open={!!emp} onClose={onClose} title={`Điều chỉnh phép năm ${year} · ${emp?.name ?? ''}`} actions={<><button className="btn" onClick={onClose}>Huỷ</button>
    <button id="adj-save" className="btn primary" disabled={!ok || busy} onClick={async () => { setBusy(true); try { await api(`/leave/balances/${emp!.id}/adjust`, { body: { year, days: Number(days), reason: reason.trim() } }); toast('Đã điều chỉnh số ngày phép', 'ok'); setDays(''); setReason(''); onDone(); } catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); } }}>Lưu</button></>}>
    <div className="field"><label>Số ngày (+ cộng / − trừ, bước 0,5)</label><input id="adj-days" className="input" type="number" step={0.5} value={days} onChange={(e) => setDays(e.target.value)} placeholder="VD: 2 hoặc -1.5" /></div>
    <div className="field"><label>Lý do (bắt buộc, ghi vào nhật ký)</label><input id="adj-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="VD: Thưởng phép do làm thêm dịp Tết" /></div>
  </Dialog>;
}

/** Tab "Nghỉ phép" trong hồ sơ nhân viên */
export function LeaveTab({ emp }: { emp: { id: string; name: string } }) {
  const a = useAdmin(); const year = Number(new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 4));
  const [y, setY] = useState(year); const [adj, setAdj] = useState(false);
  const { data, error, reload } = useLoad(() => api<{ balance: Balance; requests: LeaveReq[]; adjustments: { id: string; year: number; days: number; reason: string; createdAt: string }[]; explanations: Explanation[] }>(`/leave/employees/${emp.id}?year=${y}`), [emp.id, y]);
  if (error) return <ErrorBox error={error} retry={reload} />;
  if (!data) return <Spinner />;
  return <div className="stack" id="emp-leave-tab">
    <div className="row between"><select className="input" style={{ width: 120 }} value={y} onChange={(e) => setY(Number(e.target.value))}>{[year + 1, year, year - 1].map((x) => <option key={x} value={x}>Năm {x}</option>)}</select>
      {a.isAdmin && <button className="btn sm" onClick={() => setAdj(true)}>± Điều chỉnh phép</button>}</div>
    <BalanceGrid b={data.balance} />
    <h4 style={{ margin: '8px 0 0' }}>Đơn nghỉ</h4>
    {data.requests.length ? <table className="table"><tbody>{data.requests.map((r) => <tr key={r.id}>
      <td><TypeChip t={r.type} /> {r.type?.name}</td><td className="nowrap">{range(r)}</td><td className="right">{num(r.days)} ngày</td>
      <td><span className={'badge ' + ST[r.status][1]}>{ST[r.status][0]}</span>{r.reviewReason && <div className="small muted">{r.reviewReason}</div>}</td></tr>)}</tbody></table> : <div className="muted small">Chưa có đơn nghỉ.</div>}
    {data.adjustments.length > 0 && <><h4 style={{ margin: '8px 0 0' }}>Điều chỉnh tay</h4>
      <table className="table"><tbody>{data.adjustments.map((x) => <tr key={x.id}><td>Năm {x.year}</td><td><b>{x.days > 0 ? '+' : ''}{num(x.days)}</b> ngày</td><td>{x.reason}</td><td className="small muted">{fmtDateTime(x.createdAt)}</td></tr>)}</tbody></table></>}
    {data.explanations.length > 0 && <><h4 style={{ margin: '8px 0 0' }}>Giải trình chấm công</h4>
      <table className="table"><tbody>{data.explanations.map((x) => <tr key={x.id}><td className="nowrap">{fmtDate(x.workDate)}</td><td>{x.typeLabel}{x.overLimit && <span className="badge warn" style={{ marginLeft: 6 }}>vượt hạn mức</span>}</td>
        <td className="small">{[x.inTime && 'vào ' + x.inTime, x.outTime && 'ra ' + x.outTime].filter(Boolean).join(' · ')}</td><td><span className={'badge ' + ST[x.status][1]}>{ST[x.status][0]}</span></td></tr>)}</tbody></table></>}
    <AdjustDialog emp={adj ? emp : null} year={y} onClose={() => setAdj(false)} onDone={() => { setAdj(false); reload(); }} />
  </div>;
}

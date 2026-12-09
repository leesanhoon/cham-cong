'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useAdmin } from '@/lib/admin';
import { Avatar, Dialog, ErrorBox, fmtDate, fmtDateTime, Spinner, useLoad, useToast, WD_FULL } from '@/lib/ui';

interface OTDetail { in: string | null; out: string | null; shift: string | null }
interface OT { id: string; employeeId: string; workDate: string; minutesRequested: number; minutesApproved: number; status: 'pending' | 'approved' | 'rejected'; source: string; dayType: string; detail: OTDetail; note: string; reviewReason: string | null; approvedAt: string | null; employee?: { id: string; code: string; name: string; departmentId: string; color: string } }
const hm = (m: number) => `${Math.floor(m / 60)}g${String(m % 60).padStart(2, '0')}`;
const DAY: Record<string, [string, string]> = { thuong: ['Ngày thường · 150%', ''], nghi: ['Ngày nghỉ · 200%', 'warn'], le: ['Ngày lễ · 300%', 'bad'] };
const ST: Record<string, [string, string]> = { pending: ['Chờ duyệt', 'warn'], approved: ['Đã duyệt', 'ok'], rejected: ['Từ chối', 'bad'] };

export default function OvertimePage() {
  const a = useAdmin(); const toast = useToast();
  const [status, setStatus] = useState<'pending' | 'done' | 'all'>('pending');
  const [month, setMonth] = useState(new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7));
  const { data, error, loading, reload } = useLoad(() => api<OT[]>(`/overtime?status=${status}&month=${month}`), [status, month]);
  const [sel, setSel] = useState<Set<string>>(new Set()); const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<{ ids: string[]; minutes: string } | null>(null);
  const [rej, setRej] = useState<{ ids: string[]; reason: string } | null>(null);
  const rows = data || []; const pend = rows.filter((r) => r.status === 'pending' && r.employeeId !== a.me?.id);
  

  async function scan() {
    setBusy(true); try { const r = await api<{ created: number; updated: number; days: number }>('/overtime/scan', { body: { month } }); toast(`Đã quét: ${r.created} yêu cầu mới, ${r.updated} cập nhật`, 'ok'); reload(); } catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }
  async function review(ids: string[], action: 'approve' | 'reject', extra: { minutes?: number; reason?: string } = {}) {
    setBusy(true);
    try { const r = await api<{ updated: number; skipped: number; lockedMonths: string[] }>('/overtime/review', { body: { ids, action, ...extra } });
      toast(`${action === 'approve' ? 'Đã duyệt' : 'Đã từ chối'} ${r.updated} yêu cầu${r.skipped ? ` · bỏ qua ${r.skipped}${r.lockedMonths.length ? ' (tháng đã chốt lương)' : ''}` : ''}`, r.updated ? 'ok' : 'bad');
      setSel(new Set()); reload(); a.refreshPending?.();
    } catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }
  const total = (k: 'minutesRequested' | 'minutesApproved') => rows.reduce((t, r) => t + r[k], 0);

  return <>
    <div className="iso" style={{ marginBottom: 14 }}>Tăng ca được tính từ giờ chấm công: phần làm <b>sau giờ kết thúc ca</b> (và trên ngày nghỉ/ngày lễ: toàn bộ thời gian làm). Dưới ngưỡng tối thiểu (cài đặt lương) sẽ bỏ qua. Chỉ phút <b>đã duyệt</b> mới được trả lương tăng ca. Quản lý duyệt được nhân viên phòng mình (không tự duyệt cho mình).</div>
    <div className="card pad row wrap" style={{ marginBottom: 12 }}>
      <div className="field"><label>Tháng</label><input className="input" type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></div>
      <div className="field"><label>Trạng thái</label><select id="ot-status" className="input" value={status} onChange={(e) => { setStatus(e.target.value as any); setSel(new Set()); }}><option value="pending">Chờ duyệt</option><option value="done">Đã xử lý</option><option value="all">Tất cả</option></select></div>
      <button id="ot-scan" className="btn" style={{ alignSelf: 'flex-end' }} disabled={busy} onClick={scan}>⟳ Quét tăng ca từ chấm công</button>
      <div className="grow" />
      <span className="small muted" style={{ alignSelf: 'flex-end' }}>{rows.length} dòng · đề xuất {hm(total('minutesRequested'))} · đã duyệt {hm(total('minutesApproved'))}</span>
      {sel.size > 0 && <><button id="ot-approve-sel" className="btn ok" style={{ alignSelf: 'flex-end' }} disabled={busy} onClick={() => review([...sel], 'approve')}>✓ Duyệt {sel.size}</button>
        <button className="btn danger" style={{ alignSelf: 'flex-end' }} disabled={busy} onClick={() => setRej({ ids: [...sel], reason: '' })}>✕ Từ chối {sel.size}</button></>}
    </div>
    {error && <ErrorBox error={error} retry={reload} />}
    {loading && !data ? <Spinner /> : <div className="card tbl-wrap"><table className="table" id="ot-table"><thead><tr>
      <th style={{ width: 30 }}>{pend.length > 0 && <input type="checkbox" checked={sel.size === pend.length} onChange={(e) => setSel(e.target.checked ? new Set(pend.map((r) => r.id)) : new Set())} />}</th>
      <th>Nhân viên</th><th>Ngày</th><th>Loại ngày</th><th>Giờ chấm</th><th className="right">Đề xuất</th><th className="right">Được duyệt</th><th>Trạng thái</th><th /></tr></thead>
      <tbody>{rows.length ? rows.map((r) => { const can = r.status === 'pending' && r.employeeId !== a.me?.id; const d: Partial<OTDetail> = r.detail || {};
        return <tr key={r.id} data-ot={r.id}>
          <td>{can && <input type="checkbox" checked={sel.has(r.id)} onChange={(e) => { const s = new Set(sel); e.target.checked ? s.add(r.id) : s.delete(r.id); setSel(s); }} />}</td>
          <td><div className="row" style={{ gap: 8 }}>{r.employee && <Avatar e={r.employee} size={30} />}<div><b>{r.employee?.name}</b><div className="small muted">{r.employee?.code} · {a.deptName(r.employee?.departmentId)}</div></div></div></td>
          <td className="nowrap">{fmtDate(r.workDate)}<div className="small muted">{WD_FULL[new Date(r.workDate + 'T00:00:00Z').getUTCDay()]}</div></td>
          <td><span className={'badge ' + (DAY[r.dayType]?.[1] ?? '')}>{DAY[r.dayType]?.[0] ?? r.dayType}</span></td>
          <td className="small">{d.in && d.out ? <>{d.in} → {d.out}{d.shift ? <span className="muted"> (ca {d.shift})</span> : <span className="muted"> (không có ca)</span>}</> : r.source === 'manual' ? 'Nhập tay' : ''}{r.note && <div className="muted">{r.note}</div>}</td>
          <td className="right"><b>{hm(r.minutesRequested)}</b></td>
          <td className="right">{r.status === 'approved' ? <b style={{ color: 'var(--ok)' }}>{hm(r.minutesApproved)}</b> : '—'}</td>
          <td><span className={'badge ' + ST[r.status][1]}>{ST[r.status][0]}</span>{r.reviewReason && <div className="small muted">{r.reviewReason}</div>}{r.approvedAt && <div className="small muted">{fmtDateTime(r.approvedAt)}</div>}</td>
          <td className="right nowrap">{can && <><button className="btn sm ok" disabled={busy} onClick={() => review([r.id], 'approve')}>Duyệt</button>
            <button className="btn sm ghost" disabled={busy} onClick={() => setEdit({ ids: [r.id], minutes: String(r.minutesRequested) })}>Duyệt ít hơn</button>
            <button className="btn sm danger" disabled={busy} onClick={() => setRej({ ids: [r.id], reason: '' })}>Từ chối</button></>}</td></tr>; })
        : <tr><td colSpan={9} className="empty">{status === 'pending' ? 'Không có yêu cầu tăng ca chờ duyệt. Bấm “Quét tăng ca từ chấm công” để tạo từ giờ chấm.' : 'Không có dữ liệu.'}</td></tr>}</tbody></table></div>}
    <Dialog open={!!edit} onClose={() => setEdit(null)} title="Duyệt số phút tăng ca" actions={<><button className="btn" onClick={() => setEdit(null)}>Huỷ</button>
      <button className="btn primary" disabled={!(Number(edit?.minutes) > 0)} onClick={async () => { await review(edit!.ids, 'approve', { minutes: Number(edit!.minutes) }); setEdit(null); }}>Duyệt</button></>}>
      <div className="field"><label>Số phút được duyệt (không vượt quá đề xuất)</label><input className="input" type="number" min={1} value={edit?.minutes ?? ''} onChange={(e) => setEdit({ ...edit!, minutes: e.target.value })} /></div>
    </Dialog>
    <Dialog open={!!rej} onClose={() => setRej(null)} title={`Từ chối ${rej?.ids.length ?? 0} yêu cầu tăng ca`} actions={<><button className="btn" onClick={() => setRej(null)}>Huỷ</button>
      <button className="btn danger" disabled={!rej?.reason.trim()} onClick={async () => { await review(rej!.ids, 'reject', { reason: rej!.reason.trim() }); setRej(null); }}>Từ chối</button></>}>
      <div className="field"><label>Lý do (bắt buộc)</label><input className="input" autoFocus value={rej?.reason ?? ''} onChange={(e) => setRej({ ...rej!, reason: e.target.value })} placeholder="VD: Không có yêu cầu làm thêm" /></div>
    </Dialog>
  </>;
}

'use client';
import { useState } from 'react';
import { api, photoUrl } from '@/lib/api';
import { useAdmin } from '@/lib/admin';
import type { Punch } from '@/lib/types';
import { Avatar, Dialog, ErrorBox, fmtDate, fmtDateTime, METHOD_LABEL, MiniMap, osmLink, Spinner, useConfirm, useLoad, useToast, WD, wdOf } from '@/lib/ui';

export default function ApprovalsPage() {
  const a = useAdmin(); const toast = useToast(); const confirm = useConfirm();
  const [tab, setTab] = useState<'pending' | 'done'>('pending');
  const { data, error, loading, reload } = useLoad(() => api<Punch[]>('/punches?status=' + tab), [tab]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [rej, setRej] = useState<{ ids: string[]; reason: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [zoom, setZoom] = useState<string | null>(null);
  const list = data || [];
  const mine = (p: Punch) => p.employeeId === a.me.id;

  async function review(ids: string[], action: 'approve' | 'reject', reason?: string) {
    setBusy(true);
    try {
      const r = await api<{ updated: number; skipped: number }>('/punches/review', { body: { ids, action, reason } });
      toast(`${action === 'approve' ? 'Đã duyệt' : 'Đã từ chối'} ${r.updated} lần chấm${r.skipped ? ` · bỏ qua ${r.skipped} (của chính bạn hoặc đã xử lý)` : ''}`, r.updated ? 'ok' : 'bad');
      setSel(new Set()); setRej(null); reload(); a.refreshPending();
    } catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }
  async function approveMany(ids: string[]) {
    if (!(await confirm({ title: `Duyệt ${ids.length} lần chấm?`, ok: 'Duyệt tất cả' }))) return;
    review(ids, 'approve');
  }
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const selectable = list.filter((p) => !mine(p));

  return <>
    <div className="iso" style={{ marginBottom: 14 }}>Các lần chấm công <b>ngoài bán kính và không bắt wifi công ty</b> (hoặc ngoài lịch ca) sẽ vào đây. Quản lý xem ảnh + vị trí rồi duyệt hoặc từ chối. Bị từ chối thì lần chấm đó không tính công.</div>
    <div className="tabs">
      <button className={tab === 'pending' ? 'on' : ''} onClick={() => { setTab('pending'); setSel(new Set()); }}>Chờ duyệt ({a.pending})</button>
      <button className={tab === 'done' ? 'on' : ''} onClick={() => { setTab('done'); setSel(new Set()); }}>Đã xử lý</button>
    </div>
    {tab === 'pending' && selectable.length > 0 && <div className="row wrap" style={{ marginBottom: 10 }}>
      <label className="row small"><input type="checkbox" checked={selectable.every((p) => sel.has(p.id))} onChange={(e) => setSel(e.target.checked ? new Set(selectable.map((p) => p.id)) : new Set())} /> Chọn tất cả</label>
      {sel.size > 0 ? <><button className="btn ok sm" disabled={busy} onClick={() => approveMany([...sel])}>✓ Duyệt {sel.size} lần đã chọn</button>
        <button className="btn danger sm" disabled={busy} onClick={() => setRej({ ids: [...sel], reason: '' })}>✕ Từ chối {sel.size} lần</button></>
        : <button className="btn ok sm" disabled={busy} onClick={() => approveMany(selectable.map((p) => p.id))}>✓ Duyệt tất cả {selectable.length} lần</button>}
    </div>}
    {error && <ErrorBox error={error} retry={reload} />}
    {loading && !data ? <Spinner /> : <div className="card">{list.length ? list.map((r) => {
      const b = a.branches.find((x) => x.id === r.branchId); const s = a.shiftById(r.shiftId); const e = r.employee;
      return <div key={r.id} className="appr">
        <div className="appr-wrap">{r.hasPhoto ? <img src={photoUrl(r.id)} alt="ảnh chấm công" className="photo" style={{ cursor: 'zoom-in' }} onClick={() => setZoom(r.id)} loading="lazy" /> : <div className="photo" style={{ width: 110, height: 137, borderRadius: 10, display: 'grid', placeItems: 'center' }}>Không ảnh</div>}</div>
        <div>
          <div className="row">{tab === 'pending' && !mine(r) && <input type="checkbox" checked={sel.has(r.id)} onChange={() => toggle(r.id)} aria-label="Chọn" />}
            {e && <Avatar e={e} size={28} />}<b>{e?.name}</b><span className="muted small">{e?.code} · {a.deptName(e?.departmentId)}</span></div>
          <div style={{ marginTop: 8 }}><b>{r.type === 'in' ? 'Vào ca' : 'Ra ca'} lúc {r.time}</b> · {WD[wdOf(r.workDate)]} {fmtDate(r.workDate)} · {s ? `${s.name} (${s.start}–${s.end})` : 'Ngoài lịch'}</div>
          <div className="small muted" style={{ marginTop: 4 }}>📍 {r.distanceM != null ? <>Cách {b?.name || 'chi nhánh'} <b style={{ color: 'var(--bad)' }}>{r.distanceM.toLocaleString('vi')} m</b> (cho phép {b?.radiusM ?? '?'} m)</> : 'Không có vị trí GPS'}
            {r.lat != null && r.lng != null && <> · <a href={osmLink(r.lat, r.lng)} target="_blank" rel="noreferrer">xem bản đồ ↗</a></>}
            {r.accuracy != null && <> · sai số ±{Math.round(r.accuracy)} m</>} · 📶 {r.wifiSsid || 'không có wifi'} · {METHOD_LABEL[r.method]}
            {r.offline && <> · <span className="badge warn">gửi chậm do mất mạng</span></>}</div>
          {r.note && <div style={{ marginTop: 8, padding: '8px 10px', background: '#f6f8fb', borderRadius: 8 }}>💬 “{r.note}”</div>}
          <div className="row" style={{ marginTop: 10 }}>{r.status === 'pending' ? (mine(r) ? <span className="badge">Lần chấm của bạn — người khác duyệt</span> : <>
            <button className="btn ok sm" disabled={busy} onClick={() => review([r.id], 'approve')}>✓ Duyệt</button>
            <button className="btn danger sm" disabled={busy} onClick={() => setRej({ ids: [r.id], reason: '' })}>✕ Từ chối</button></>)
            : r.status === 'approved' ? <span className="badge ok">Đã duyệt{r.reviewedAt ? ' · ' + fmtDateTime(r.reviewedAt) : ''}</span>
              : r.status === 'rejected' ? <><span className="badge bad">Đã từ chối{r.reviewedAt ? ' · ' + fmtDateTime(r.reviewedAt) : ''}</span>{r.reviewReason && <span className="small muted">Lý do: {r.reviewReason}</span>}</> : null}</div>
        </div>
        <div className="mapc">{b ? <MiniMap radius={b.radiusM} dist={r.distanceM} w={300} h={180} /> : null}</div>
      </div>;
    }) : <div className="empty">{tab === 'pending' ? 'Không có lần chấm nào cần duyệt 🎉' : 'Chưa có.'}</div>}</div>}

    <Dialog open={!!rej} onClose={() => setRej(null)} title={rej && rej.ids.length > 1 ? `Từ chối ${rej.ids.length} lần chấm?` : 'Từ chối lần chấm công này?'}
      actions={<><button className="btn" onClick={() => setRej(null)}>Huỷ</button><button className="btn danger" disabled={busy || !rej?.reason.trim()} onClick={() => rej && review(rej.ids, 'reject', rej.reason.trim())}>Từ chối</button></>}>
      <p>Lần chấm này sẽ không được tính công. Nhân viên thấy lý do trên app.</p>
      <div className="field"><label>Lý do (bắt buộc)</label><input className="input" autoFocus value={rej?.reason || ''} onChange={(e) => rej && setRej({ ...rej, reason: e.target.value })} placeholder="VD: Không ở công ty, không báo trước" maxLength={300} /></div>
    </Dialog>
    <Dialog open={!!zoom} onClose={() => setZoom(null)} title="Ảnh chấm công" actions={<button className="btn" onClick={() => setZoom(null)}>Đóng</button>}>
      {zoom && <img src={photoUrl(zoom)} alt="ảnh chấm công" style={{ width: '100%', borderRadius: 10 }} />}
    </Dialog>
  </>;
}

'use client';
/* Đơn từ: duyệt nghỉ phép + giải trình chấm công, lịch nghỉ tháng, số ngày phép của nhân viên */
import { useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { DeptOptions, useAdmin } from '@/lib/admin';
import { AdjustDialog, Balance, Explanation, fileUrl, LeaveReq, LeaveType, num, range, ST, TypeChip } from '@/lib/leave';
import { Avatar, Dialog, ErrorBox, fmtDate, fmtDateTime, Spinner, useLoad, useToast, WD, wdOf } from '@/lib/ui';

type Tab = 'pending' | 'done' | 'calendar' | 'balances';
const thisMonth = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7);
const todayStr = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);

export default function LeavePage() {
  const [tab, setTab] = useState<Tab>('pending');
  return <>
    <div className="iso" style={{ marginBottom: 14, maxWidth: "62ch" }}>Nghỉ phép theo Bộ luật Lao động 2019 (Điều 113–115): phép năm 12 ngày, +1 ngày mỗi đủ 5 năm; việc riêng có lương (kết hôn 3, con kết hôn 1, tang 3 ngày). Chỉ tính ngày có ca, bỏ ngày nghỉ và ngày lễ.
      Quản lý duyệt được nhân viên phòng mình (không tự duyệt cho mình). Đơn chạm tháng đã chốt lương không duyệt/huỷ được.</div>
    <div className="tabs" id="lv-tabs">
      {([['pending', 'Chờ duyệt'], ['done', 'Đã xử lý'], ['calendar', 'Lịch nghỉ'], ['balances', 'Số ngày phép']] as [Tab, string][]).map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
    </div>
    {tab === 'pending' || tab === 'done' ? <Requests status={tab} /> : tab === 'calendar' ? <Calendar /> : <Balances />}
  </>;
}

function Requests({ status }: { status: 'pending' | 'done' }) {
  const a = useAdmin(); const toast = useToast();
  const [month, setMonth] = useState(status === 'done' ? thisMonth() : '');
  const [dept, setDept] = useState(''); const [typeId, setTypeId] = useState(''); const [q, setQ] = useState('');
  const types = useLoad(() => api<LeaveType[]>('/leave/types'), []);
  const qs = `status=${status}${month ? '&month=' + month : ''}${dept ? '&departmentId=' + dept : ''}${typeId ? '&typeId=' + typeId : ''}`;
  const L = useLoad(() => api<LeaveReq[]>(`/leave/requests?${qs}`), [qs]);
  const X = useLoad(() => api<Explanation[]>(`/explanations?status=${status}${month ? '&month=' + month : ''}`), [status, month]);
  const [sel, setSel] = useState<Set<string>>(new Set()); const [selX, setSelX] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false); const [rej, setRej] = useState<{ kind: 'leave' | 'exp'; ids: string[]; reason: string } | null>(null);
  const [create, setCreate] = useState(false);
  const match = (e?: { name: string; code: string; departmentId: string }) => !!e && (!q || (e.name + ' ' + e.code).toLowerCase().includes(q.toLowerCase())) && (!dept || e.departmentId === dept);
  const rows = (L.data || []).filter((r) => match(r.employee));
  const xrows = (X.data || []).filter((r) => match(r.employee));
  const canL = rows.filter((r) => r.status === 'pending' && !r.self && !r.locked); const canX = xrows.filter((r) => r.status === 'pending' && !r.self);

  async function review(kind: 'leave' | 'exp', ids: string[], action: 'approve' | 'reject', reason?: string) {
    setBusy(true);
    try {
      const r = await api<{ updated: number; skipped: { id: string; reason: string }[] }>(kind === 'leave' ? '/leave/review' : '/explanations/review', { body: { ids, action, reason } });
      toast(`${action === 'approve' ? 'Đã duyệt' : 'Đã từ chối'} ${r.updated} ${kind === 'leave' ? 'đơn nghỉ' : 'giải trình'}${r.skipped.length ? ` · bỏ qua ${r.skipped.length}: ${[...new Set(r.skipped.map((s) => s.reason))].join(', ')}` : ''}`, r.updated ? 'ok' : 'bad');
      setSel(new Set()); setSelX(new Set()); L.reload(); X.reload();
    } catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }
  async function cancel(r: LeaveReq) {
    if (!confirm(`Huỷ đơn nghỉ ${range(r)} của ${r.employee?.name}? Số ngày phép sẽ được trả lại.`)) return;
    try { await api(`/leave/requests/${r.id}/cancel`, { method: 'POST' }); toast('Đã huỷ đơn', 'ok'); L.reload(); } catch (e: any) { toast(e.message, 'bad'); }
  }

  return <>
    <div className="card pad row wrap" style={{ marginBottom: 12 }}>
      <div className="field"><label>Tháng</label><input className="input" type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></div>
      <div className="field"><label>Phòng ban</label><select className="input" value={dept} onChange={(e) => setDept(e.target.value)}><DeptOptions all /></select></div>
      <div className="field"><label>Loại nghỉ</label><select className="input" value={typeId} onChange={(e) => setTypeId(e.target.value)}><option value="">Tất cả loại</option>{types.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
      <div className="field"><label>Tìm</label><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tên, mã NV…" /></div>
      <div className="grow" />
      <button id="lv-create" className="btn" style={{ alignSelf: 'flex-end' }} onClick={() => setCreate(true)}>＋ Tạo đơn thay nhân viên</button>
    </div>

    <div className="card pad" style={{ marginBottom: 14 }}>
      <div className="row between"><h3 style={{ margin: 0 }}>Đơn nghỉ phép <span className="badge">{rows.length}</span></h3>
        {sel.size > 0 && <span className="row"><button id="lv-approve-sel" className="btn ok" disabled={busy} onClick={() => review('leave', [...sel], 'approve')}>✓ Duyệt {sel.size} đơn</button>
          <button className="btn danger" disabled={busy} onClick={() => setRej({ kind: 'leave', ids: [...sel], reason: '' })}>✕ Từ chối {sel.size}</button></span>}</div>
      {L.error && <ErrorBox error={L.error} retry={L.reload} />}
      {L.loading && !L.data ? <Spinner /> : <div className="tbl-wrap"><table className="table" id="lv-table" style={{ marginTop: 8 }}><thead><tr>
        <th style={{ width: 30 }}>{status === 'pending' && canL.length > 0 && <input type="checkbox" aria-label="Chọn tất cả" checked={sel.size === canL.length} onChange={(e) => setSel(e.target.checked ? new Set(canL.map((r) => r.id)) : new Set())} />}</th>
        <th>Nhân viên</th><th>Loại</th><th>Thời gian</th><th className="right">Số ngày</th><th>Lý do</th>{status === 'pending' && <th className="right">Phép còn</th>}<th>Trạng thái</th><th /></tr></thead>
        <tbody>{rows.length ? rows.map((r) => { const can = r.status === 'pending' && !r.self && !r.locked;
          return <tr key={r.id} data-lv={r.id}>
            <td>{can && <input type="checkbox" checked={sel.has(r.id)} onChange={(e) => { const s = new Set(sel); e.target.checked ? s.add(r.id) : s.delete(r.id); setSel(s); }} />}</td>
            <td><div className="row" style={{ gap: 8 }}>{r.employee && <Avatar e={r.employee} size={30} />}<div><b>{r.employee?.name}</b><div className="small muted">{r.employee?.code} · {a.deptName(r.employee?.departmentId)}</div></div></div></td>
            <td><TypeChip t={r.type} /> <span className="small">{r.type?.name}</span>{r.type && !r.type.paid && !r.type.countsAsWork && <div className="small muted">không hưởng lương</div>}</td>
            <td className="nowrap">{range(r)}{r.fromDate !== r.toDate && <div className="small muted">{r.dates.length} ngày làm việc</div>}</td>
            <td className="right"><b>{num(r.days)}</b></td>
            <td className="small" style={{ maxWidth: 260 }}>{r.reason || <span className="muted">—</span>}{r.hasFile && <div><a href={fileUrl(r.id)} target="_blank" rel="noreferrer">📎 {r.originalName || 'file đính kèm'}</a></div>}</td>
            {status === 'pending' && <td className="right">{r.type?.usesBalance && r.remaining != null ? <span style={{ color: r.remaining < 0 ? 'var(--bad)' : undefined }}>{num(r.remaining)}</span> : '—'}</td>}
            <td><span className={'badge ' + ST[r.status][1]}>{ST[r.status][0]}</span>{r.locked && <div className="small muted">tháng đã chốt lương</div>}{r.reviewReason && <div className="small muted">{r.reviewReason}</div>}{r.reviewedAt && <div className="small muted">{fmtDateTime(r.reviewedAt)}</div>}</td>
            <td className="right nowrap">{can && <><button className="btn sm ok" disabled={busy} onClick={() => review('leave', [r.id], 'approve')}>Duyệt</button> <button className="btn sm danger" disabled={busy} onClick={() => setRej({ kind: 'leave', ids: [r.id], reason: '' })}>Từ chối</button></>}
              {r.self && r.status === 'pending' && <span className="small muted">đơn của bạn</span>}
              {r.status === 'approved' && !r.locked && !r.self && <button className="btn sm ghost" onClick={() => cancel(r)}>Huỷ đơn</button>}</td></tr>; })
          : <tr><td colSpan={9} className="empty">{status === 'pending' ? 'Không có đơn nghỉ chờ duyệt.' : 'Không có dữ liệu.'}</td></tr>}</tbody></table></div>}
    </div>

    <div className="card pad">
      <div className="row between"><h3 style={{ margin: 0 }}>Giải trình chấm công <span className="badge">{xrows.length}</span></h3>
        {selX.size > 0 && <span className="row"><button className="btn ok" disabled={busy} onClick={() => review('exp', [...selX], 'approve')}>✓ Duyệt {selX.size}</button>
          <button className="btn danger" disabled={busy} onClick={() => setRej({ kind: 'exp', ids: [...selX], reason: '' })}>✕ Từ chối {selX.size}</button></span>}</div>
      <div className="small muted">Duyệt “quên chấm / lỗi thiết bị” sẽ thêm lần chấm bổ sung theo giờ đề xuất (nguồn: giải trình, không có ảnh) — lần chấm gốc giữ nguyên. Duyệt “đi trễ / về sớm có lý do” bỏ phút trễ/sớm của ngày đó (không bị phạt, không mất chuyên cần).</div>
      {X.error && <ErrorBox error={X.error} retry={X.reload} />}
      {X.loading && !X.data ? <Spinner /> : <div className="tbl-wrap"><table className="table" id="exp-table" style={{ marginTop: 8 }}><thead><tr>
        <th style={{ width: 30 }}>{status === 'pending' && canX.length > 0 && <input type="checkbox" aria-label="Chọn tất cả" checked={selX.size === canX.length} onChange={(e) => setSelX(e.target.checked ? new Set(canX.map((r) => r.id)) : new Set())} />}</th>
        <th>Nhân viên</th><th>Ngày</th><th>Loại</th><th>Giờ đề xuất</th><th>Giờ đã chấm</th><th>Lý do</th><th>Trạng thái</th><th /></tr></thead>
        <tbody>{xrows.length ? xrows.map((x) => { const can = x.status === 'pending' && !x.self;
          return <tr key={x.id} data-exp={x.id}>
            <td>{can && <input type="checkbox" checked={selX.has(x.id)} onChange={(e) => { const s = new Set(selX); e.target.checked ? s.add(x.id) : s.delete(x.id); setSelX(s); }} />}</td>
            <td><div className="row" style={{ gap: 8 }}>{x.employee && <Avatar e={x.employee} size={30} />}<div><b>{x.employee?.name}</b><div className="small muted">{x.employee?.code} · {a.deptName(x.employee?.departmentId)}</div></div></div></td>
            <td className="nowrap">{fmtDate(x.workDate)}<div className="small muted">{WD[wdOf(x.workDate)]}</div></td>
            <td>{x.typeLabel}{x.overLimit && <div><span className="badge warn" title="Vượt số lần giải trình quên chấm trong tháng">vượt hạn mức tháng</span></div>}</td>
            <td className="small">{[x.inTime && 'Vào ' + x.inTime, x.outTime && 'Ra ' + x.outTime].filter(Boolean).join(' · ') || '—'}</td>
            <td className="small">{x.punches?.length ? x.punches.map((p, i) => <span key={i}>{i ? ' · ' : ''}{p.type === 'in' ? 'Vào' : 'Ra'} {p.time}{p.source === 'giai_trinh' ? '*' : ''}</span>) : <span className="muted">không có</span>}</td>
            <td className="small" style={{ maxWidth: 240 }}>{x.reason}</td>
            <td><span className={'badge ' + ST[x.status][1]}>{ST[x.status][0]}</span>{x.reviewReason && <div className="small muted">{x.reviewReason}</div>}</td>
            <td className="right nowrap">{can && <><button className="btn sm ok" disabled={busy} onClick={() => review('exp', [x.id], 'approve')}>Duyệt</button> <button className="btn sm danger" disabled={busy} onClick={() => setRej({ kind: 'exp', ids: [x.id], reason: '' })}>Từ chối</button></>}{x.self && x.status === 'pending' && <span className="small muted">của bạn</span>}</td></tr>; })
          : <tr><td colSpan={9} className="empty">{status === 'pending' ? 'Không có giải trình chờ duyệt.' : 'Không có dữ liệu.'}</td></tr>}</tbody></table></div>}
    </div>

    <Dialog open={!!rej} onClose={() => setRej(null)} title={`Từ chối ${rej?.ids.length ?? 0} ${rej?.kind === 'leave' ? 'đơn nghỉ' : 'giải trình'}`} actions={<><button className="btn" onClick={() => setRej(null)}>Huỷ</button>
      <button className="btn danger" disabled={!rej?.reason.trim()} onClick={async () => { await review(rej!.kind, rej!.ids, 'reject', rej!.reason.trim()); setRej(null); }}>Từ chối</button></>}>
      <div className="field"><label>Lý do (bắt buộc — nhân viên sẽ thấy)</label><input className="input" autoFocus value={rej?.reason ?? ''} onChange={(e) => setRej({ ...rej!, reason: e.target.value })} placeholder="VD: Trùng lịch kiểm kê, đề nghị đổi ngày" /></div>
    </Dialog>
    {create && <CreateDialog types={types.data || []} onClose={() => setCreate(false)} onDone={() => { setCreate(false); L.reload(); }} />}
  </>;
}

function CreateDialog({ types, onClose, onDone }: { types: LeaveType[]; onClose: () => void; onDone: () => void }) {
  const toast = useToast(); const a = useAdmin();
  const emps = useLoad(() => api<{ id: string; code: string; name: string; status: string }[]>('/employees'), []);
  const [v, setV] = useState({ employeeId: '', leaveTypeId: '', fromDate: todayStr(), toDate: todayStr(), part: 'full', reason: '', approve: true });
  const [file, setFile] = useState<File | null>(null); const [busy, setBusy] = useState(false);
  const prev = useLoad(() => v.employeeId && v.fromDate && v.toDate >= v.fromDate ? api<{ days: number; dates: unknown[] }>(`/leave/preview?from=${v.fromDate}&to=${v.toDate}&part=${v.part}&employeeId=${v.employeeId}`) : Promise.resolve(null), [v.employeeId, v.fromDate, v.toDate, v.part]);
  async function save() {
    setBusy(true);
    try { const f = new FormData(); f.append('data', JSON.stringify({ ...v, approve: v.approve && v.employeeId !== a.me.id })); if (file) f.append('file', file);
      await api('/leave/requests', { form: f, method: 'POST' }); toast('Đã tạo đơn nghỉ', 'ok'); onDone(); } catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }
  return <Dialog open onClose={onClose} title="Tạo đơn nghỉ thay nhân viên" actions={<><button className="btn" onClick={onClose}>Huỷ</button><button id="cr-save" className="btn primary" disabled={busy || !v.employeeId || !v.leaveTypeId} onClick={save}>Tạo đơn</button></>}>
    <div className="stack">
      <div className="field"><label>Nhân viên</label><select id="cr-emp" className="input" value={v.employeeId} onChange={(e) => setV({ ...v, employeeId: e.target.value })}><option value="">— Chọn —</option>{emps.data?.filter((e) => e.status === 'active').map((e) => <option key={e.id} value={e.id}>{e.code} · {e.name}</option>)}</select></div>
      <div className="field"><label>Loại nghỉ</label><select id="cr-type" className="input" value={v.leaveTypeId} onChange={(e) => setV({ ...v, leaveTypeId: e.target.value })}><option value="">— Chọn —</option>{types.filter((t) => !t.archived).map((t) => <option key={t.id} value={t.id}>{t.name}{t.maxDaysPerRequest ? ` (tối đa ${t.maxDaysPerRequest} ngày)` : ''}</option>)}</select></div>
      <div className="row"><div className="field grow"><label>Từ ngày</label><input className="input" type="date" value={v.fromDate} onChange={(e) => setV({ ...v, fromDate: e.target.value, toDate: e.target.value > v.toDate || v.part !== 'full' ? e.target.value : v.toDate })} /></div>
        <div className="field grow"><label>Đến ngày</label><input className="input" type="date" value={v.toDate} min={v.fromDate} disabled={v.part !== 'full'} onChange={(e) => setV({ ...v, toDate: e.target.value })} /></div>
        <div className="field"><label>Buổi</label><select className="input" value={v.part} onChange={(e) => setV({ ...v, part: e.target.value, toDate: e.target.value !== 'full' ? v.fromDate : v.toDate })}><option value="full">Cả ngày</option><option value="am">Buổi sáng</option><option value="pm">Buổi chiều</option></select></div></div>
      {prev.data && <div className="small">Tính <b>{num(prev.data.days)}</b> ngày ({prev.data.dates.length} ngày có ca; bỏ ngày nghỉ & lễ)</div>}
      {prev.error && <div className="small" style={{ color: 'var(--bad)' }}>{prev.error}</div>}
      <div className="field"><label>Lý do</label><input className="input" value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} /></div>
      <div className="field"><label>Giấy tờ đính kèm (ảnh/PDF, ≤ 10 MB)</label><input className="input" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} /></div>
      <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={v.approve} onChange={(e) => setV({ ...v, approve: e.target.checked })} /> Duyệt luôn (không áp dụng cho đơn của chính bạn)</label>
    </div>
  </Dialog>;
}

function Calendar() {
  const a = useAdmin(); const [month, setMonth] = useState(thisMonth()); const [dept, setDept] = useState('');
  const { data, error, loading, reload } = useLoad(() => api<{ days: { date: string; holiday: string | null; items: { requestId: string; status: string; part: string; employee: { name: string; code: string }; type: { name: string; cell: string; color: string } }[] }[] }>(`/leave/calendar?month=${month}${dept ? '&departmentId=' + dept : ''}`), [month, dept]);
  const lead = data ? (wdOf(data.days[0].date) + 6) % 7 : 0; const today = todayStr();
  return <>
    <div className="card pad row wrap" style={{ marginBottom: 12 }}>
      <div className="field"><label>Tháng</label><input className="input" type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></div>
      <div className="field"><label>Phòng ban</label><select className="input" value={dept} onChange={(e) => setDept(e.target.value)}><DeptOptions all /></select></div>
      <div className="grow" /><span className="small muted" style={{ alignSelf: 'flex-end' }}>Nét đứt = đơn đang chờ duyệt{!a.isAdmin ? ' · chỉ hiện nhân viên trong phạm vi của bạn' : ''}</span>
    </div>
    {error && <ErrorBox error={error} retry={reload} />}
    {loading && !data ? <Spinner /> : data && <div className="card pad"><div className="lv-cal" id="lv-cal">
      {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => <div key={d} className="h">{d}</div>)}
      {Array.from({ length: lead }).map((_, i) => <div key={'x' + i} />)}
      {data.days.map((d) => <div key={d.date} className={`d ${wdOf(d.date) === 0 || wdOf(d.date) === 6 ? 'we' : ''} ${d.holiday ? 'hol' : ''} ${d.date === today ? 'today' : ''}`}>
        <div className="n"><span>{Number(d.date.slice(8))}</span>{d.items.length > 0 && <span className="badge">{d.items.length}</span>}</div>
        {d.holiday && <div className="small" style={{ color: 'var(--warn)' }}>🎌 {d.holiday}</div>}
        {d.items.slice(0, 5).map((it, i) => <span key={i} className={'it' + (it.status === 'pending' ? ' pend' : '')} style={{ background: it.type.color }} title={`${it.employee.name} · ${it.type.name}${it.part !== 'full' ? (it.part === 'am' ? ' (sáng)' : ' (chiều)') : ''}${it.status === 'pending' ? ' · chờ duyệt' : ''}`}>{it.part !== 'full' ? '½' : ''}{it.type.cell} · {it.employee.name.split(' ').slice(-2).join(' ')}</span>)}
        {d.items.length > 5 && <div className="small muted">+{d.items.length - 5} người</div>}
      </div>)}
    </div></div>}
  </>;
}

function Balances() {
  const a = useAdmin(); const y0 = Number(todayStr().slice(0, 4));
  const [year, setYear] = useState(y0); const [dept, setDept] = useState(''); const [q, setQ] = useState(''); const [adj, setAdj] = useState<{ id: string; name: string } | null>(null);
  const { data, error, loading, reload } = useLoad(() => api<{ year: number; rows: { employee: { id: string; code: string; name: string; departmentId: string; color: string; joinedAt: string | null; title: string }; balance: Balance }[] }>(`/leave/balances?year=${year}${dept ? '&departmentId=' + dept : ''}`), [year, dept]);
  const rows = useMemo(() => (data?.rows || []).filter((r) => !q || (r.employee.name + ' ' + r.employee.code).toLowerCase().includes(q.toLowerCase())), [data, q]);
  return <>
    <div className="card pad row wrap" style={{ marginBottom: 12 }}>
      <div className="field"><label>Năm</label><select className="input" value={year} onChange={(e) => setYear(Number(e.target.value))}>{[y0 + 1, y0, y0 - 1].map((x) => <option key={x} value={x}>{x}</option>)}</select></div>
      <div className="field"><label>Phòng ban</label><select className="input" value={dept} onChange={(e) => setDept(e.target.value)}><DeptOptions all /></select></div>
      <div className="field"><label>Tìm</label><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tên, mã NV…" /></div>
      <div className="grow" /><span className="small muted" style={{ alignSelf: 'flex-end', maxWidth: 520 }}>Được hưởng = 12 ngày + 1 ngày mỗi đủ 5 năm (Điều 113, 114); năm vào làm tính theo số tháng làm việc, làm tròn xuống 0,5 ngày.</span>
    </div>
    {error && <ErrorBox error={error} retry={reload} />}
    {loading && !data ? <Spinner /> : <div className="card tbl-wrap"><table className="table" id="bal-table"><thead><tr>
      <th>Nhân viên</th><th>Ngày vào làm</th><th className="right">Được hưởng</th><th className="right">Chuyển sang</th><th className="right">Điều chỉnh</th><th className="right">Đã nghỉ</th><th className="right">Chờ duyệt</th><th className="right">Còn lại</th><th /></tr></thead>
      <tbody>{rows.map(({ employee: e, balance: b }) => <tr key={e.id} data-bal={e.code}>
        <td><div className="row" style={{ gap: 8 }}><Avatar e={e} size={28} /><div><b>{e.name}</b><div className="small muted">{e.code} · {a.deptName(e.departmentId)}</div></div></div></td>
        <td className="small">{e.joinedAt ? fmtDate(e.joinedAt) : '—'}</td>
        <td className="right">{num(b.entitlement)}{b.seniority > 0 && <div className="small muted">+{b.seniority} thâm niên</div>}{b.prorated && <div className="small muted">{b.months} tháng</div>}</td>
        <td className="right">{b.carriedUsable ? num(b.carriedUsable) : '–'}{b.carriedExpired > 0 && <div className="small muted">mất {num(b.carriedExpired)}</div>}</td>
        <td className="right">{b.adjustments ? (b.adjustments > 0 ? '+' : '') + num(b.adjustments) : '–'}</td>
        <td className="right">{b.used ? num(b.used) : '–'}</td><td className="right">{b.pending ? num(b.pending) : '–'}</td>
        <td className="right"><b style={{ color: b.remaining < 0 ? 'var(--bad)' : 'var(--ok)' }}>{num(b.remaining)}</b></td>
        <td className="right">{a.isAdmin && <button className="btn sm ghost" onClick={() => setAdj({ id: e.id, name: e.name })}>± Điều chỉnh</button>}</td></tr>)}
        {!rows.length && <tr><td colSpan={9} className="empty">Không có nhân viên.</td></tr>}</tbody></table></div>}
    <AdjustDialog emp={adj} year={year} onClose={() => setAdj(null)} onDone={() => { setAdj(null); reload(); }} />
  </>;
}

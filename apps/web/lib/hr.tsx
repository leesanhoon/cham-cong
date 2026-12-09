'use client';
/* Các tab hồ sơ nhân sự trong ngăn "Hồ sơ nhân viên" (chỉ admin): Giấy tờ · Hợp đồng · Người phụ thuộc */
import { useRef, useState } from 'react';
import { CONTRACT_TYPE_LABEL, DOC_TYPE_LABEL, RELATION_LABEL } from '@cc/shared';
import { api, docUrl } from './api';
import type { Contract, ContractType, Dependent, DocType, Employee, EmpDocument, Relation } from './types';
import { fmtDate, Spinner, useConfirm, useLoad, useToast } from './ui';

export const todayVN = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const fmtMonth = (m?: string | null) => (m ? m.slice(5, 7) + '/' + m.slice(0, 4) : '');
const fmtSize = (n?: number | null) => (!n ? '' : n < 1024 * 1024 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1024 / 1024).toFixed(1) + ' MB');
const DOC_KIND: Record<DocType, string> = { cccd: 'info', hop_dong: 'brand', bang_cap: 'ok', suc_khoe: 'warn', so_bhxh: 'info', so_yeu_ly_lich: '', khac: '' };
const ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp';
const MAX = 10 * 1024 * 1024;

/** Badge trạng thái hạn: đã hết hạn (đỏ) · còn ≤ 30 ngày (cam) · còn hạn (xanh) */
export function ExpiryBadge({ date, none = 'Không thời hạn' }: { date: string | null; none?: string }) {
  if (!date) return <span className="badge">{none}</span>;
  const left = daysBetween(todayVN(), date);
  if (left < 0) return <span className="badge bad">Đã hết hạn {-left} ngày</span>;
  if (left <= 30) return <span className="badge warn">{left === 0 ? 'Hết hạn hôm nay' : `Còn ${left} ngày`}</span>;
  return <span className="badge ok">Còn hạn</span>;
}

function checkFile(f: File): string | null {
  if (!/\.(pdf|jpe?g|png|webp)$/i.test(f.name)) return 'Chỉ nhận file PDF, JPG, PNG hoặc WEBP';
  if (f.size > MAX) return 'File quá lớn (tối đa 10 MB)';
  return null;
}

/** Ô kéo-thả chọn file */
function DropFile({ file, onFile, compact }: { file: File | null; onFile: (f: File | null) => void; compact?: boolean }) {
  const [drag, setDrag] = useState(false); const toast = useToast(); const inp = useRef<HTMLInputElement>(null);
  const take = (f?: File | null) => { if (!f) return; const e = checkFile(f); if (e) { toast(e, 'bad'); return; } onFile(f); };
  return <div className="drop" style={{ padding: compact ? 14 : 22, ...(drag ? { borderColor: 'var(--brand)', background: 'var(--brand-soft)' } : {}) }}
    onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); take(e.dataTransfer.files?.[0]); }}>
    {file ? <div className="row between"><span>📎 <b>{file.name}</b> <span className="muted small">{fmtSize(file.size)}</span></span><button type="button" className="btn sm ghost" onClick={() => { onFile(null); if (inp.current) inp.current.value = ''; }}>✕ Bỏ</button></div>
      : <><div className="small"><b>Kéo file scan vào đây</b> hoặc <label className="btn sm" style={{ marginLeft: 6 }}>Chọn file<input ref={inp} type="file" accept={ACCEPT} hidden onChange={(e) => take(e.target.files?.[0])} /></label></div>
        <div className="small muted" style={{ marginTop: 6 }}>PDF, JPG, PNG, WEBP · tối đa 10 MB</div></>}
  </div>;
}

async function uploadDoc(empId: string, f: { type: DocType; title: string; number?: string; issuedAt?: string; expiresAt?: string; note?: string }, file: File | null) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(f)) if (v != null && v !== '') fd.append(k, String(v));
  if (file) fd.append('file', file, file.name);
  return api<EmpDocument>(`/employees/${empId}/documents`, { form: fd });
}

/** Nút xem / tải file giấy tờ */
function FileLinks({ d }: { d: EmpDocument }) {
  if (!d.hasFile) return <span className="small muted">Chưa có file</span>;
  return <span className="row" style={{ gap: 6 }}>
    <a className="btn sm" href={docUrl(d.id)} target="_blank" rel="noopener">👁 Xem</a>
    <a className="btn sm ghost" href={docUrl(d.id, true)} title={d.originalName || ''}>⬇</a></span>;
}

// =============================== GIẤY TỜ ===============================
const blankDoc = () => ({ type: 'cccd' as DocType, title: '', number: '', issuedAt: '', expiresAt: '', note: '' });

export function DocsTab({ emp }: { emp: Employee }) {
  const toast = useToast(); const confirm = useConfirm();
  const { data, error, loading, reload } = useLoad(() => api<EmpDocument[]>(`/employees/${emp.id}/documents`), [emp.id]);
  const [f, setF] = useState(blankDoc()); const [file, setFile] = useState<File | null>(null);
  const [adding, setAdding] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);

  async function save() {
    setErr(null);
    const title = f.title.trim() || DOC_TYPE_LABEL[f.type];
    if (f.expiresAt && f.issuedAt && f.expiresAt < f.issuedAt) { setErr('Ngày hết hạn phải sau ngày cấp'); return; }
    setBusy(true);
    try { await uploadDoc(emp.id, { ...f, title }, file); toast('Đã lưu giấy tờ', 'ok'); setF(blankDoc()); setFile(null); setAdding(false); reload(); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  async function del(d: EmpDocument) {
    if (!(await confirm({ title: 'Xoá giấy tờ?', danger: true, ok: 'Xoá', body: <p>Xoá <b>{d.title}</b>{d.hasFile ? ' và file scan đính kèm' : ''}. Không khôi phục được. Hợp đồng / người phụ thuộc đang gắn file này sẽ bị bỏ liên kết.</p> }))) return;
    try { await api('/documents/' + d.id, { method: 'DELETE' }); toast('Đã xoá', 'ok'); reload(); } catch (e: any) { toast(e.message, 'bad'); }
  }

  return <div className="stack">
    <div className="row between"><span className="muted small">{data ? data.length + ' giấy tờ' : ''}</span>
      {!adding && <button className="btn primary sm" onClick={() => setAdding(true)}>+ Thêm giấy tờ</button>}</div>
    {adding && <div className="card pad stack" style={{ boxShadow: 'none' }}>
      <b>Thêm giấy tờ</b>
      <div className="grid2"><div className="field"><label>Loại giấy tờ</label><select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as DocType })}>
        {Object.entries(DOC_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="field"><label>Tên giấy tờ</label><input className="input" value={f.title} placeholder={DOC_TYPE_LABEL[f.type]} onChange={(e) => setF({ ...f, title: e.target.value })} /></div></div>
      <div className="grid2"><div className="field"><label>Số hiệu</label><input className="input" value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} /></div>
        <div className="grid2"><div className="field"><label>Ngày cấp</label><input className="input" type="date" value={f.issuedAt} onChange={(e) => setF({ ...f, issuedAt: e.target.value })} /></div>
          <div className="field"><label>Ngày hết hạn</label><input className="input" type="date" value={f.expiresAt} onChange={(e) => setF({ ...f, expiresAt: e.target.value })} /></div></div></div>
      <div className="field"><label>Ghi chú</label><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
      <DropFile file={file} onFile={setFile} />
      {err && <div className="err-box">{err}</div>}
      <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={() => { setAdding(false); setErr(null); setFile(null); }}>Huỷ</button>
        <button className="btn primary" onClick={save} disabled={busy}>{busy ? 'Đang tải lên…' : 'Lưu giấy tờ'}</button></div>
    </div>}
    {error ? <div className="err-box">{error}</div> : loading && !data ? <Spinner /> : !data!.length ? <div className="empty">Chưa có giấy tờ nào.</div> :
      data!.map((d) => <div key={d.id} className="rec" style={{ alignItems: 'center' }}>
        {d.hasFile && d.mime?.startsWith('image/') ? <a href={docUrl(d.id)} target="_blank" rel="noopener" style={{ flex: 'none' }}><img src={docUrl(d.id)} alt={d.title} style={{ width: 86, height: 54, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--line)' }} loading="lazy" /></a>
          : <div style={{ width: 86, height: 54, borderRadius: 6, background: d.hasFile ? 'var(--bad-soft)' : 'var(--line2)', color: d.hasFile ? 'var(--bad)' : 'var(--muted)', display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 700, flex: 'none' }}>{d.hasFile ? 'PDF' : 'Không file'}</div>}
        <div className="grow">
          <div className="row wrap" style={{ gap: 6 }}><span className={'badge ' + DOC_KIND[d.type]}>{DOC_TYPE_LABEL[d.type]}</span><b>{d.title}</b>{d.number && <span className="muted small">Số {d.number}</span>}</div>
          <div className="small muted" style={{ marginTop: 4 }}>{d.issuedAt ? 'Cấp ' + fmtDate(d.issuedAt) : ''}{d.expiresAt ? ' · Hết hạn ' + fmtDate(d.expiresAt) : ''}{d.hasFile ? ' · ' + (d.originalName || '') + ' ' + fmtSize(d.size) : ''}{d.note ? ' · ' + d.note : ''}</div>
        </div>
        {d.expiresAt ? <ExpiryBadge date={d.expiresAt} /> : null}
        <FileLinks d={d} />
        <button className="btn sm danger" onClick={() => del(d)} aria-label={'Xoá ' + d.title}>Xoá</button>
      </div>)}
  </div>;
}

// =============================== HỢP ĐỒNG ===============================
type CForm = { id?: string; type: ContractType; number: string; startDate: string; endDate: string; note: string; documentId: string };
const blankC = (): CForm => ({ type: 'xac_dinh', number: '', startDate: todayVN(), endDate: '', note: '', documentId: '' });

function contractStatus(c: Contract, latestId?: string) {
  const t = todayVN();
  if (c.startDate > t) return <span className="badge info">Chưa bắt đầu</span>;
  if (c.endDate && c.endDate < t) return c.id === latestId ? <span className="badge bad">Đã hết hạn — cần gia hạn</span> : <span className="badge">Đã kết thúc</span>;
  if (c.endDate && daysBetween(t, c.endDate) <= 30) return <span className="badge warn">Còn {daysBetween(t, c.endDate)} ngày</span>;
  return <span className="badge ok">Đang hiệu lực</span>;
}

export function ContractsTab({ emp }: { emp: Employee }) {
  const toast = useToast(); const confirm = useConfirm();
  const { data, error, loading, reload } = useLoad(() => Promise.all([api<Contract[]>(`/employees/${emp.id}/contracts`), api<EmpDocument[]>(`/employees/${emp.id}/documents`)]), [emp.id]);
  const [f, setF] = useState<CForm | null>(null); const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [list, docs] = data || [[], []]; const docMap = new Map(docs.map((d) => [d.id, d]));

  const add = () => { setErr(null); setFile(null); const last = list[0]; const f0 = blankC(); if (last?.endDate) f0.startDate = new Date(Date.parse(last.endDate) + 864e5).toISOString().slice(0, 10); setF(f0); };
  async function save() {
    if (!f) return; setErr(null);
    if (f.type !== 'khong_xac_dinh' && !f.endDate) { setErr('Hợp đồng có thời hạn cần ngày kết thúc'); return; }
    if (f.endDate && f.endDate < f.startDate) { setErr('Ngày kết thúc phải sau ngày bắt đầu'); return; }
    setBusy(true);
    try {
      let documentId = f.documentId || null;
      if (file) documentId = (await uploadDoc(emp.id, { type: 'hop_dong', title: 'Hợp đồng ' + CONTRACT_TYPE_LABEL[f.type].toLowerCase() + (f.number ? ' số ' + f.number : ''), number: f.number, issuedAt: f.startDate, expiresAt: f.endDate }, file)).id;
      const body = { type: f.type, number: f.number.trim(), startDate: f.startDate, endDate: f.type === 'khong_xac_dinh' ? null : f.endDate, note: f.note.trim(), documentId };
      if (f.id) await api('/contracts/' + f.id, { method: 'PATCH', body }); else await api(`/employees/${emp.id}/contracts`, { body });
      toast(f.id ? 'Đã cập nhật hợp đồng' : 'Đã thêm hợp đồng', 'ok'); setF(null); setFile(null); reload();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  async function del(c: Contract) {
    if (!(await confirm({ title: 'Xoá hợp đồng?', danger: true, ok: 'Xoá', body: <p>Xoá hợp đồng <b>{CONTRACT_TYPE_LABEL[c.type]}</b> {c.number && <>số <b>{c.number}</b></>} ({fmtDate(c.startDate)}{c.endDate ? ' – ' + fmtDate(c.endDate) : ''}). File scan (nếu có) vẫn giữ trong tab Giấy tờ.</p> }))) return;
    try { await api('/contracts/' + c.id, { method: 'DELETE' }); toast('Đã xoá', 'ok'); reload(); } catch (e: any) { toast(e.message, 'bad'); }
  }

  return <div className="stack">
    <div className="row between"><span className="muted small">{data ? list.length + ' hợp đồng' : ''}</span>{!f && <button className="btn primary sm" onClick={add}>+ Thêm hợp đồng</button>}</div>
    {f && <div className="card pad stack" style={{ boxShadow: 'none' }}>
      <b>{f.id ? 'Sửa hợp đồng' : 'Thêm hợp đồng'}</b>
      <div className="grid2"><div className="field"><label>Loại hợp đồng</label><select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as ContractType, ...(e.target.value === 'khong_xac_dinh' ? { endDate: '' } : {}) })}>
        {Object.entries(CONTRACT_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="field"><label>Số hợp đồng</label><input className="input" value={f.number} placeholder="VD: 012/2026/HĐLĐ" onChange={(e) => setF({ ...f, number: e.target.value })} /></div></div>
      <div className="grid2"><div className="field"><label>Ngày bắt đầu *</label><input className="input" type="date" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} /></div>
        <div className="field"><label>Ngày kết thúc {f.type !== 'khong_xac_dinh' && '*'}</label><input className="input" type="date" value={f.endDate} disabled={f.type === 'khong_xac_dinh'} onChange={(e) => setF({ ...f, endDate: e.target.value })} />
          {f.type !== 'khong_xac_dinh' && <div className="row" style={{ gap: 4 }}>{[2, 12, 36].map((m) => <button key={m} type="button" className="btn sm ghost" onClick={() => { const d = new Date(f.startDate + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + m); d.setUTCDate(d.getUTCDate() - 1); setF({ ...f, endDate: d.toISOString().slice(0, 10) }); }}>+{m} tháng</button>)}</div>}</div></div>
      <div className="field"><label>Ghi chú</label><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
      <div className="field"><label>File hợp đồng (bản scan)</label>
        <select className="input" value={file ? '__new' : f.documentId} disabled={!!file} onChange={(e) => setF({ ...f, documentId: e.target.value })}>
          <option value="">— Không đính kèm —</option>{docs.filter((d) => d.hasFile).map((d) => <option key={d.id} value={d.id}>{DOC_TYPE_LABEL[d.type]} · {d.title}</option>)}{file && <option value="__new">File mới: {file.name}</option>}</select></div>
      {!f.documentId && <DropFile file={file} onFile={setFile} compact />}
      {err && <div className="err-box">{err}</div>}
      <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={() => { setF(null); setFile(null); }}>Huỷ</button>
        <button className="btn primary" onClick={save} disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu hợp đồng'}</button></div>
    </div>}
    {error ? <div className="err-box">{error}</div> : loading && !data ? <Spinner /> : !list.length ? <div className="empty">Chưa có hợp đồng nào.</div> :
      list.map((c) => { const d = c.documentId ? docMap.get(c.documentId) : undefined; return <div key={c.id} className="rec" style={{ alignItems: 'center' }}>
        <div className="grow">
          <div className="row wrap" style={{ gap: 8 }}><b>{CONTRACT_TYPE_LABEL[c.type]}</b>{c.number && <span className="muted small">Số {c.number}</span>}{contractStatus(c, list[0]?.id)}</div>
          <div className="small" style={{ marginTop: 4 }}>{fmtDate(c.startDate)} – {c.endDate ? fmtDate(c.endDate) : 'không thời hạn'}{c.note && <span className="muted"> · {c.note}</span>}</div>
        </div>
        {d ? <FileLinks d={d} /> : <span className="small muted">Chưa có file</span>}
        <button className="btn sm ghost" onClick={() => { setErr(null); setFile(null); setF({ id: c.id, type: c.type, number: c.number, startDate: c.startDate, endDate: c.endDate || '', note: c.note, documentId: c.documentId || '' }); }}>Sửa</button>
        <button className="btn sm danger" onClick={() => del(c)}>Xoá</button>
      </div>; })}
  </div>;
}

// =============================== NGƯỜI PHỤ THUỘC ===============================
type DForm = { id?: string; name: string; relation: Relation; dob: string; taxCode: string; idNumber: string; fromMonth: string; toMonth: string; note: string };
const blankD = (): DForm => ({ name: '', relation: 'con', dob: '', taxCode: '', idNumber: '', fromMonth: todayVN().slice(0, 7), toMonth: '', note: '' });
const validIn = (d: Dependent, month: string) => d.fromMonth <= month && (!d.toMonth || d.toMonth >= month);

export function DependentsTab({ emp }: { emp: Employee }) {
  const toast = useToast(); const confirm = useConfirm();
  const { data, error, loading, reload } = useLoad(() => api<Dependent[]>(`/employees/${emp.id}/dependents`), [emp.id]);
  const [f, setF] = useState<DForm | null>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const month = todayVN().slice(0, 7); const valid = (data || []).filter((d) => validIn(d, month)).length;

  async function save() {
    if (!f) return; setErr(null);
    if (!f.name.trim()) { setErr('Cần nhập họ tên'); return; }
    if (f.toMonth && f.toMonth < f.fromMonth) { setErr('Tháng kết thúc phải sau tháng bắt đầu'); return; }
    setBusy(true);
    const body = { name: f.name.trim(), relation: f.relation, dob: f.dob || null, taxCode: f.taxCode.trim(), idNumber: f.idNumber.trim(), fromMonth: f.fromMonth, toMonth: f.toMonth || null, note: f.note.trim() };
    try { if (f.id) await api('/dependents/' + f.id, { method: 'PATCH', body }); else await api(`/employees/${emp.id}/dependents`, { body });
      toast('Đã lưu người phụ thuộc', 'ok'); setF(null); reload(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  async function del(d: Dependent) {
    if (!(await confirm({ title: 'Xoá người phụ thuộc?', danger: true, ok: 'Xoá', body: <p>Xoá <b>{d.name}</b> khỏi danh sách giảm trừ gia cảnh của {emp.name}. Nếu chỉ thôi giảm trừ từ một tháng, hãy sửa “Đến tháng” thay vì xoá.</p> }))) return;
    try { await api('/dependents/' + d.id, { method: 'DELETE' }); toast('Đã xoá', 'ok'); reload(); } catch (e: any) { toast(e.message, 'bad'); }
  }

  return <div className="stack">
    <div className="row between"><span>{data && <>Đang giảm trừ tháng {fmtMonth(month)}: <b>{valid}</b> người <span className="muted small">/ {data.length} đã đăng ký</span></>}</span>
      {!f && <button className="btn primary sm" onClick={() => { setErr(null); setF(blankD()); }}>+ Thêm người phụ thuộc</button>}</div>
    {f && <div className="card pad stack" style={{ boxShadow: 'none' }}>
      <b>{f.id ? 'Sửa người phụ thuộc' : 'Thêm người phụ thuộc'}</b>
      <div className="grid2"><div className="field"><label>Họ tên *</label><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div className="grid2"><div className="field"><label>Quan hệ</label><select className="input" value={f.relation} onChange={(e) => setF({ ...f, relation: e.target.value as Relation })}>
          {Object.entries(RELATION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div className="field"><label>Ngày sinh</label><input className="input" type="date" value={f.dob} onChange={(e) => setF({ ...f, dob: e.target.value })} /></div></div></div>
      <div className="grid2"><div className="field"><label>MST người phụ thuộc</label><input className="input" value={f.taxCode} onChange={(e) => setF({ ...f, taxCode: e.target.value })} /></div>
        <div className="field"><label>CCCD / số định danh</label><input className="input" value={f.idNumber} onChange={(e) => setF({ ...f, idNumber: e.target.value })} /></div></div>
      <div className="grid2"><div className="field"><label>Giảm trừ từ tháng *</label><input className="input" type="month" value={f.fromMonth} onChange={(e) => setF({ ...f, fromMonth: e.target.value })} /></div>
        <div className="field"><label>Đến tháng (trống = vẫn đang giảm trừ)</label><input className="input" type="month" value={f.toMonth} onChange={(e) => setF({ ...f, toMonth: e.target.value })} /></div></div>
      <div className="field"><label>Ghi chú</label><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
      {err && <div className="err-box">{err}</div>}
      <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={() => setF(null)}>Huỷ</button>
        <button className="btn primary" onClick={save} disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</button></div>
    </div>}
    {error ? <div className="err-box">{error}</div> : loading && !data ? <Spinner /> : !data!.length ? <div className="empty">Chưa đăng ký người phụ thuộc.</div> :
      data!.map((d) => <div key={d.id} className="rec" style={{ alignItems: 'center' }}>
        <div className="grow">
          <div className="row wrap" style={{ gap: 8 }}><b>{d.name}</b><span className="badge">{RELATION_LABEL[d.relation]}</span>
            {validIn(d, month) ? <span className="badge ok">Đang giảm trừ</span> : d.fromMonth > month ? <span className="badge info">Chưa đến</span> : <span className="badge">Đã hết</span>}</div>
          <div className="small muted" style={{ marginTop: 4 }}>{d.dob ? 'Sinh ' + fmtDate(d.dob) + ' · ' : ''}Giảm trừ {fmtMonth(d.fromMonth)} – {d.toMonth ? fmtMonth(d.toMonth) : 'nay'}{d.taxCode ? ' · MST ' + d.taxCode : ''}{d.idNumber ? ' · CCCD ' + d.idNumber : ''}{d.note ? ' · ' + d.note : ''}</div>
        </div>
        <button className="btn sm ghost" onClick={() => { setErr(null); setF({ id: d.id, name: d.name, relation: d.relation, dob: d.dob || '', taxCode: d.taxCode || '', idNumber: d.idNumber || '', fromMonth: d.fromMonth, toMonth: d.toMonth || '', note: d.note }); }}>Sửa</button>
        <button className="btn sm danger" onClick={() => del(d)}>Xoá</button>
      </div>)}
  </div>;
}

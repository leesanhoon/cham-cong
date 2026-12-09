'use client';
/* Cài đặt nghỉ phép & giải trình + bảng loại nghỉ (chỉ admin) */
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { LeaveType } from '@/lib/leave';
import { Dialog, ErrorBox, Spinner, useLoad, useToast } from '@/lib/ui';

interface S { baseDays: number; carryOver: boolean; carryExpiry: string; allowNegative: boolean; explainWindowDays: number; explainMonthlyLimit: number }
const CELLS = ['P', 'R', 'KL', 'Ô', 'TS', 'CT'];

export default function LeaveSettingsPage() {
  const toast = useToast();
  const st = useLoad(() => api<S>('/leave/settings'), []);
  const tp = useLoad(() => api<LeaveType[]>('/leave/types'), []);
  const [v, setV] = useState<S | null>(null); const [busy, setBusy] = useState(false); const [edit, setEdit] = useState<Partial<LeaveType> | null>(null);
  useEffect(() => { if (st.data) setV(st.data); }, [st.data]);
  async function save() { setBusy(true); try { setV(await api<S>('/leave/settings', { method: 'PUT', body: v })); toast('Đã lưu cài đặt', 'ok'); } catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); } }
  async function saveType() {
    const t = edit!; const body = { name: t.name, cell: t.cell, paid: !!t.paid, usesBalance: !!t.usesBalance, countsAsWork: !!t.countsAsWork, requiresDocument: !!t.requiresDocument, maxDaysPerRequest: t.maxDaysPerRequest ?? null, color: t.color || '#0f766e', sortOrder: t.sortOrder ?? 0, note: t.note || '', archived: !!t.archived };
    try { if (t.id) await api(`/leave/types/${t.id}`, { method: 'PUT', body }); else await api('/leave/types', { body }); toast('Đã lưu loại nghỉ', 'ok'); setEdit(null); tp.reload(); } catch (e: any) { toast(e.message, 'bad'); }
  }
  if (st.error) return <ErrorBox error={st.error} retry={st.reload} />;
  if (!v) return <Spinner />;
  const set = (k: keyof S, x: unknown) => setV({ ...v, [k]: x });
  return <div className="stack">
    <div className="card pad" id="lv-settings"><h3 style={{ marginTop: 0 }}>Phép năm</h3>
      <div className="row wrap">
        <div className="field"><label>Số ngày phép cơ bản / năm</label><input className="input" type="number" step={0.5} value={v.baseDays} onChange={(e) => set('baseDays', Number(e.target.value))} /><span className="small muted">Điều 113: 12 ngày (công việc bình thường); 14 / 16 ngày cho công việc nặng nhọc, độc hại…</span></div>
        <div className="field"><label>Hạn dùng phép năm trước (MM-DD)</label><input className="input" value={v.carryExpiry} onChange={(e) => set('carryExpiry', e.target.value)} disabled={!v.carryOver} /></div>
      </div>
      <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={v.carryOver} onChange={(e) => set('carryOver', e.target.checked)} /> Cho chuyển phép còn lại sang năm sau (Điều 113 khoản 4: thoả thuận gộp tối đa 3 năm; ở đây chuyển 1 năm, dùng đến hạn trên)</label>
      <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={v.allowNegative} onChange={(e) => set('allowNegative', e.target.checked)} /> Cho nghỉ vượt số phép còn lại (âm phép)</label>
      <h3>Giải trình chấm công</h3>
      <div className="row wrap">
        <div className="field"><label>Cho giải trình trong (ngày gần nhất)</label><input className="input" type="number" min={1} value={v.explainWindowDays} onChange={(e) => set('explainWindowDays', Number(e.target.value))} /></div>
        <div className="field"><label>Số lần quên chấm / lỗi thiết bị mỗi tháng</label><input className="input" type="number" min={0} value={v.explainMonthlyLimit} onChange={(e) => set('explainMonthlyLimit', Number(e.target.value))} /><span className="small muted">Vượt vẫn gửi được nhưng bị đánh dấu “vượt hạn mức”.</span></div>
      </div>
      <button id="lv-settings-save" className="btn primary" disabled={busy} onClick={save}>Lưu cài đặt</button>
    </div>
    <div className="card pad"><div className="row between"><h3 style={{ margin: 0 }}>Loại nghỉ</h3><button className="btn sm" onClick={() => setEdit({ cell: 'R', paid: true, color: '#7c3aed', sortOrder: 20 })}>＋ Thêm loại</button></div>
      {tp.error ? <ErrorBox error={tp.error} retry={tp.reload} /> : !tp.data ? <Spinner /> : <table className="table" style={{ marginTop: 8 }}><thead><tr><th>Ký hiệu</th><th>Tên</th><th>Hưởng lương</th><th>Trừ phép năm</th><th>Tính công</th><th>Cần giấy tờ</th><th>Tối đa / lần</th><th>Ghi chú</th><th /></tr></thead>
        <tbody>{tp.data.map((t) => <tr key={t.id} style={{ opacity: t.archived ? 0.5 : 1 }}>
          <td><span className="chip" style={{ background: t.color }}>{t.cell}</span></td><td><b>{t.name}</b>{t.archived && <span className="badge" style={{ marginLeft: 6 }}>ẩn</span>}</td>
          <td>{t.paid ? '✓' : '—'}</td><td>{t.usesBalance ? '✓' : '—'}</td><td>{t.countsAsWork ? '✓' : '—'}</td><td>{t.requiresDocument ? '✓' : '—'}</td><td>{t.maxDaysPerRequest ?? '—'}</td>
          <td className="small muted">{t.note}</td><td className="right"><button className="btn sm ghost" onClick={() => setEdit(t)}>Sửa</button></td></tr>)}</tbody></table>}
    </div>
    <Dialog open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Sửa loại nghỉ' : 'Thêm loại nghỉ'} actions={<><button className="btn" onClick={() => setEdit(null)}>Huỷ</button><button className="btn primary" disabled={!edit?.name?.trim()} onClick={saveType}>Lưu</button></>}>
      {edit && <div className="stack">
        <div className="row"><div className="field grow"><label>Tên</label><input className="input" value={edit.name || ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
          <div className="field"><label>Ký hiệu bảng công</label><select className="input" value={edit.cell} onChange={(e) => setEdit({ ...edit, cell: e.target.value })}>{CELLS.map((c) => <option key={c}>{c}</option>)}</select></div>
          <div className="field"><label>Màu</label><input className="input" type="color" value={edit.color || '#0f766e'} onChange={(e) => setEdit({ ...edit, color: e.target.value })} /></div></div>
        {([['paid', 'Hưởng lương (tính vào công thực tế)'], ['usesBalance', 'Trừ vào phép năm'], ['countsAsWork', 'Tính như ngày đi làm (công tác)'], ['requiresDocument', 'Bắt buộc đính kèm giấy tờ'], ['archived', 'Ẩn (không cho tạo đơn mới)']] as [keyof LeaveType, string][]).map(([k, l]) =>
          <label key={k} className="row small" style={{ gap: 6 }}><input type="checkbox" checked={!!edit[k]} onChange={(e) => setEdit({ ...edit, [k]: e.target.checked })} /> {l}</label>)}
        <div className="row"><div className="field"><label>Tối đa ngày / lần (trống = không giới hạn)</label><input className="input" type="number" step={0.5} value={edit.maxDaysPerRequest ?? ''} onChange={(e) => setEdit({ ...edit, maxDaysPerRequest: e.target.value === '' ? null : Number(e.target.value) })} /></div>
          <div className="field grow"><label>Ghi chú</label><input className="input" value={edit.note || ''} onChange={(e) => setEdit({ ...edit, note: e.target.value })} /></div></div>
      </div>}
    </Dialog>
  </div>;
}

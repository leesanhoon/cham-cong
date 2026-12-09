'use client';
import { useMemo, useState } from 'react';
import { addDays, localDate, weekday } from '@cc/shared';
import { api } from '@/lib/api';
import { DeptOptions, useAdmin } from '@/lib/admin';
import type { ScheduleResp, Shift } from '@/lib/types';
import { Dialog, Drawer, ErrorBox, fmtDate, Spinner, useConfirm, useLoad, useToast, WD } from '@/lib/ui';

const mondayOf = (d: string) => addDays(d, -((weekday(d) + 6) % 7));

export default function ShiftsPage() {
  const a = useAdmin(); const toast = useToast(); const confirm = useConfirm();
  const today = localDate(new Date());
  const [from, setFrom] = useState(mondayOf(today));
  const [dept, setDept] = useState('');
  const sch = useLoad(() => api<ScheduleResp>(`/schedule?from=${from}&days=7${dept ? '&departmentId=' + dept : ''}`), [from, dept]);
  const [edit, setEdit] = useState<Shift | 'new' | null>(null);
  const [cell, setCell] = useState<{ empId: string; name: string; date: string; cur: string | null } | null>(null);
  const [pick, setPick] = useState(''); const [pickAll, setPickAll] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<{ shift: string; days: Set<string> } | null>(null);
  const [busy, setBusy] = useState(false);
  const days = sch.data?.dates || Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const emps = useMemo(() => sch.data?.employees || [], [sch.data]);

  async function put(items: { employeeId: string; date: string; shiftId: string | null }[], msg: string) {
    setBusy(true);
    try { await api('/schedule', { method: 'PUT', body: { items } }); toast(msg, 'ok'); sch.reload(); return true; }
    catch (e: any) { toast(e.message, 'bad'); return false; } finally { setBusy(false); }
  }
  async function saveCell() {
    if (!cell) return; const v = pick || null;
    const ds = pickAll ? days : [cell.date];
    if (await put(ds.map((d) => ({ employeeId: cell.empId, date: d, shiftId: v })), 'Đã xếp ca')) setCell(null);
  }
  async function copyPrev() {
    if (!emps.length) return;
    if (!(await confirm({ title: 'Chép lịch tuần trước?', ok: 'Chép', body: <p>Lịch tuần {fmtDate(addDays(from, -7))} – {fmtDate(addDays(from, -1))} của <b>{emps.length}</b> người đang hiển thị sẽ được chép sang tuần này (ghi đè).</p> }))) return;
    try {
      const prev = await api<ScheduleResp>(`/schedule?from=${addDays(from, -7)}&days=7${dept ? '&departmentId=' + dept : ''}`);
      const items = prev.employees.flatMap((e) => e.days.map((d, i) => ({ employeeId: e.id, date: addDays(from, i), shiftId: d.shiftId })));
      if (items.length) await put(items, `Đã chép ${items.length} ô từ tuần trước`);
    } catch (e: any) { toast(e.message, 'bad'); }
  }
  async function resetWeek() {
    const ids = sel.size ? [...sel] : emps.map((e) => e.id); if (!ids.length) return;
    if (!(await confirm({ title: 'Trả về lịch mặc định?', ok: 'Trả về mặc định', danger: true, body: <p>Xoá các ô sửa tay trong tuần này của <b>{ids.length}</b> người{sel.size ? ' đã chọn' : ''}; lịch quay về ca mặc định + ngày nghỉ hằng tuần.</p> }))) return;
    try { const r = await api<{ count: number }>('/schedule/reset', { body: { employeeIds: ids, from, to: addDays(from, 6) } }); toast(`Đã trả ${r.count} ô về mặc định`, 'ok'); sch.reload(); } catch (e: any) { toast(e.message, 'bad'); }
  }
  async function applyBulk() {
    if (!bulk) return; if (!bulk.days.size) { toast('Chọn ít nhất 1 ngày', 'bad'); return; }
    const items = [...sel].flatMap((id) => [...bulk.days].map((d) => ({ employeeId: id, date: d, shiftId: bulk.shift || null })));
    if (await put(items, `Đã xếp ca cho ${sel.size} người × ${bulk.days.size} ngày`)) { setBulk(null); setSel(new Set()); }
  }
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allSel = emps.length > 0 && emps.every((e) => sel.has(e.id));

  return <>
    <div className="card pad" style={{ marginBottom: 16 }}>
      <div className="row between"><h3 style={{ margin: 0 }}>Danh sách ca</h3>{a.isAdmin && <button className="btn primary sm" onClick={() => setEdit('new')}>+ Thêm ca</button>}</div>
      <div className="tbl-wrap"><table className="table" style={{ marginTop: 8 }}><thead><tr><th>Mã</th><th>Tên ca</th><th>Giờ</th><th>Nghỉ giữa ca</th><th>Cho phép trễ/sớm</th><th>Ghi chú</th><th></th></tr></thead>
        <tbody>{a.shifts.map((s) => <tr key={s.id}><td><span className="chip" style={{ background: `color-mix(in srgb, ${s.color} 78%, #000)` }}>{s.code}</span></td><td><b>{s.name}</b></td><td>{s.start} → {s.end}</td><td>{s.breakMin} phút</td><td>{s.graceMin} phút</td>
          <td>{s.overnight && <span className="badge info">🌙 Qua đêm</span>}</td><td className="right">{a.isAdmin && <button className="btn sm" onClick={() => setEdit(s)}>Sửa</button>}</td></tr>)}
          {!a.shifts.length && <tr><td colSpan={7} className="empty">Chưa có ca nào.</td></tr>}</tbody></table></div>
    </div>

    <div className="card pad">
      <div className="row wrap between" style={{ marginBottom: 10 }}>
        <h3 style={{ margin: 0 }}>Xếp ca tuần {fmtDate(from).slice(0, 5)} – {fmtDate(addDays(from, 6))}</h3>
        <div className="row wrap">
          <select className="input" style={{ width: 'auto' }} value={dept} onChange={(e) => { setDept(e.target.value); setSel(new Set()); }} aria-label="Phòng ban"><DeptOptions all /></select>
          <button className="btn sm" onClick={() => setFrom(addDays(from, -7))}>← Tuần trước</button>
          <button className="btn sm" onClick={() => setFrom(mondayOf(today))}>Tuần này</button>
          <button className="btn sm" onClick={() => setFrom(addDays(from, 7))}>Tuần sau →</button>
          <button className="btn sm" onClick={copyPrev} disabled={busy}>Chép lịch tuần trước</button>
          <button className="btn sm" onClick={resetWeek} disabled={busy}>Trả về mặc định</button>
        </div>
      </div>
      <div className="row between wrap" style={{ marginBottom: 8 }}>
        <div className="small muted">Bấm vào ô để đổi ca. Ô có viền vàng = đã sửa tay (khác lịch mặc định). Tick nhiều người để xếp ca hàng loạt.</div>
        {sel.size > 0 && <div className="row"><span className="badge brand">Đã chọn {sel.size} người</span>
          <button className="btn primary sm" onClick={() => setBulk({ shift: a.shifts[0]?.id || '', days: new Set(days.filter((d) => weekday(d) !== 0)) })}>Xếp ca hàng loạt…</button>
          <button className="btn sm ghost" onClick={() => setSel(new Set())}>Bỏ chọn</button></div>}
      </div>
      {sch.error && <ErrorBox error={sch.error} retry={sch.reload} />}
      {sch.loading && !sch.data ? <Spinner /> :
        <div className="tbl-wrap" style={{ maxHeight: 600 }}><table className="ts sched"><thead><tr>
          <th className="name"><label className="row small"><input type="checkbox" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(emps.map((e) => e.id)))} aria-label="Chọn tất cả" />Nhân viên ({emps.length})</label></th>
          {days.map((d) => <th key={d} className={weekday(d) === 0 ? 'we' : ''} style={{ minWidth: 74 }}>{WD[weekday(d)]}<br />{d.slice(8)}/{d.slice(5, 7)}{d === today ? ' •' : ''}</th>)}</tr></thead>
          <tbody>{emps.map((e) => <tr key={e.id}>
            <td className={'name' + (sel.has(e.id) ? ' sel' : '')}><label className="row" style={{ gap: 6, cursor: 'pointer' }}><input type="checkbox" checked={sel.has(e.id)} onChange={() => toggle(e.id)} />
              <span><b>{e.name}</b><div className="small muted">{e.code} · {a.deptName(e.departmentId)}</div></span></label></td>
            {e.days.map((c, i) => { const s = a.shiftById(c.shiftId); const d = days[i];
              return <td key={d} className={'cell' + (sel.has(e.id) ? ' sel' : '')} onClick={() => { setCell({ empId: e.id, name: e.name, date: d, cur: c.shiftId }); setPick(c.shiftId || ''); setPickAll(false); }} title={s ? `${s.name} ${s.start}–${s.end}` : 'Nghỉ'}>
                {s ? <span className={'chip' + (c.manual ? ' ovr' : '')} style={{ background: `color-mix(in srgb, ${s.color} 78%, #000)` }}>{s.code}</span> : <span className={'chip off' + (c.manual ? ' ovr' : '')}>Nghỉ</span>}</td>; })}
          </tr>)}{!emps.length && <tr><td colSpan={8} className="empty">Không có nhân viên.</td></tr>}</tbody></table></div>}
    </div>

    <Dialog open={!!cell} onClose={() => setCell(null)} title={cell ? `${cell.name} · ${WD[weekday(cell.date)]} ${fmtDate(cell.date)}` : ''}
      actions={<><button className="btn" onClick={() => setCell(null)}>Huỷ</button><button className="btn primary" onClick={saveCell} disabled={busy}>Lưu</button></>}>
      <div className="field"><label>Ca làm</label><select className="input" value={pick} onChange={(e) => setPick(e.target.value)} autoFocus>
        <option value="">Nghỉ</option>{a.shifts.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name} ({s.start}–{s.end})</option>)}</select></div>
      <label className="row small" style={{ marginTop: 10 }}><input type="checkbox" checked={pickAll} onChange={(e) => setPickAll(e.target.checked)} /> Áp dụng cho cả tuần này (7 ngày)</label>
    </Dialog>

    <Dialog open={!!bulk} onClose={() => setBulk(null)} title={`Xếp ca cho ${sel.size} người`}
      actions={<><button className="btn" onClick={() => setBulk(null)}>Huỷ</button><button className="btn primary" onClick={applyBulk} disabled={busy}>Áp dụng</button></>}>
      {bulk && <div className="stack">
        <div className="field"><label>Ca</label><select className="input" value={bulk.shift} onChange={(e) => setBulk({ ...bulk, shift: e.target.value })}>
          <option value="">Nghỉ</option>{a.shifts.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name} ({s.start}–{s.end})</option>)}</select></div>
        <div className="field"><label>Các ngày trong tuần</label><div className="dow">{days.map((d) => { const on = bulk.days.has(d); return <label key={d} className={on ? 'on' : ''}>
          <input type="checkbox" checked={on} onChange={() => { const n = new Set(bulk.days); if (on) n.delete(d); else n.add(d); setBulk({ ...bulk, days: n }); }} />{WD[weekday(d)]} {d.slice(8)}</label>; })}</div></div>
      </div>}
    </Dialog>

    {edit && <ShiftDrawer s={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={async () => { await a.refreshRefs(); setEdit(null); sch.reload(); }} />}
  </>;
}

function ShiftDrawer({ s, onClose, onSaved }: { s: Shift | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast(); const confirm = useConfirm();
  const [v, setV] = useState({ code: s?.code || '', name: s?.name || '', start: s?.start || '08:00', end: s?.end || '17:00', breakMin: s?.breakMin ?? 60, graceMin: s?.graceMin ?? 5, color: s?.color || '#0891b2' });
  const [busy, setBusy] = useState(false);
  const overnight = v.end <= v.start;
  async function save() {
    if (!v.code.trim() || !v.name.trim()) { toast('Nhập mã và tên ca', 'bad'); return; }
    const body = { ...v, code: v.code.trim().toUpperCase(), name: v.name.trim(), breakMin: Number(v.breakMin), graceMin: Number(v.graceMin) };
    setBusy(true);
    try { if (s) await api('/shifts/' + s.id, { method: 'PATCH', body }); else await api('/shifts', { body }); toast('Đã lưu ca', 'ok'); onSaved(); }
    catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }
  async function archive() {
    if (!s || !(await confirm({ title: `Ngừng dùng ca “${s.name}”?`, danger: true, ok: 'Ngừng dùng', body: <p>Ca được lưu trữ (dữ liệu cũ giữ nguyên). Nhân viên đang dùng ca này làm ca mặc định sẽ về “không có ca”.</p> }))) return;
    try { await api('/shifts/' + s.id, { method: 'DELETE' }); toast('Đã lưu trữ ca', 'ok'); onSaved(); } catch (e: any) { toast(e.message, 'bad'); }
  }
  return <Drawer open title={s ? 'Sửa ca ' + s.name : 'Thêm ca'} onClose={onClose}
    footer={<>{s && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={archive}>Ngừng dùng</button>}<button className="btn" onClick={onClose}>Huỷ</button><button className="btn primary" onClick={save} disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</button></>}>
    <div className="stack">
      <div className="grid2"><div className="field"><label>Mã ca (ngắn)</label><input className="input" maxLength={6} value={v.code} onChange={(e) => setV({ ...v, code: e.target.value.toUpperCase() })} /></div>
        <div className="field"><label>Tên ca</label><input className="input" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></div></div>
      <div className="grid2"><div className="field"><label>Giờ vào</label><input type="time" className="input" value={v.start} onChange={(e) => setV({ ...v, start: e.target.value })} /></div>
        <div className="field"><label>Giờ ra</label><input type="time" className="input" value={v.end} onChange={(e) => setV({ ...v, end: e.target.value })} /></div></div>
      <div className="grid2"><div className="field"><label>Nghỉ giữa ca (phút)</label><input type="number" min={0} max={240} className="input" value={v.breakMin} onChange={(e) => setV({ ...v, breakMin: Number(e.target.value) })} /></div>
        <div className="field"><label>Cho phép trễ / về sớm (phút)</label><input type="number" min={0} max={120} className="input" value={v.graceMin} onChange={(e) => setV({ ...v, graceMin: Number(e.target.value) })} /></div></div>
      <div className="field"><label>Màu</label><input type="color" value={v.color} onChange={(e) => setV({ ...v, color: e.target.value })} /></div>
      {overnight && <div className="small muted">🌙 Giờ ra nhỏ hơn giờ vào → tự hiểu là <b>ca qua đêm</b> (ra ca vào sáng hôm sau).</div>}
    </div>
  </Drawer>;
}

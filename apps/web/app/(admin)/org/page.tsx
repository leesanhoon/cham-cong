'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useAdmin } from '@/lib/admin';
import type { Branch, Department, Employee } from '@/lib/types';
import { Dialog, Drawer, MiniMap, osmLink, useConfirm, useLoad, useToast } from '@/lib/ui';

type DeptForm = { mode: 'add' | 'edit'; parent?: Department; dept?: Department; name: string; headId: string };

export default function OrgPage() {
  const a = useAdmin(); const toast = useToast(); const confirm = useConfirm();
  const ro = !a.isAdmin;
  const emps = useLoad(() => api<Employee[]>('/employees?status=active'), []);
  const [df, setDf] = useState<DeptForm | null>(null);
  const [br, setBr] = useState<Branch | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const empName = (id?: string | null) => (id && emps.data?.find((e) => e.id === id)?.name) || null;

  const visible = new Set(a.deptTree.map((x) => x.d.id));
  const roots = a.depts.filter((d) => visible.has(d.id) && (!d.parentId || !visible.has(d.parentId)));

  async function saveDept() {
    if (!df) return; const name = df.name.trim(); if (!name) { toast('Nhập tên phòng', 'bad'); return; }
    setBusy(true);
    try {
      if (df.mode === 'add') await api('/departments', { body: { name, parentId: df.parent!.id, headId: df.headId || null } });
      else await api('/departments/' + df.dept!.id, { method: 'PATCH', body: { name, headId: df.headId || null } });
      await a.refreshRefs(); setDf(null); toast(df.mode === 'add' ? 'Đã thêm phòng' : 'Đã lưu', 'ok');
    } catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }
  async function delDept(d: Department) {
    const kids = a.depts.filter((x) => x.parentId === d.id).length;
    if (d.employees || kids) { await confirm({ title: 'Chưa xoá được', cancel: null, ok: 'Đã hiểu', body: <p>Phòng <b>{d.name}</b> còn nhân viên hoặc phòng con. Chuyển họ sang phòng khác trước.</p> }); return; }
    if (!(await confirm({ title: `Xoá phòng “${d.name}”?`, danger: true, ok: 'Xoá' }))) return;
    try { await api('/departments/' + d.id, { method: 'DELETE' }); await a.refreshRefs(); toast('Đã xoá', 'ok'); } catch (e: any) { toast(e.message, 'bad'); }
  }

  const node = (d: Department) => {
    const kids = a.depts.filter((x) => x.parentId === d.id && visible.has(x.id)); const head = empName(d.headId);
    return <li key={d.id}><div className="node"><span>🏷️</span><b>{d.name}</b><span className="badge">{d.employees} người</span>{head && <span className="small muted">Trưởng: {head}</span>}
      {!ro && <span className="acts">
        <button className="btn sm ghost" onClick={() => setDf({ mode: 'add', parent: d, name: '', headId: '' })}>+ Phòng con</button>
        <button className="btn sm ghost" onClick={() => setDf({ mode: 'edit', dept: d, name: d.name, headId: d.headId || '' })}>Sửa</button>
        {d.parentId && <button className="btn sm ghost" onClick={() => delDept(d)}>Xoá</button>}</span>}</div>
      {kids.length > 0 && <ul>{kids.map(node)}</ul>}</li>;
  };

  return <div className="grid-2">
    <div className="card pad" style={{ alignSelf: 'start' }}><div className="row between"><h3 style={{ margin: 0 }}>Cây phòng ban</h3>{!ro && <span className="small muted">Rê chuột vào phòng để sửa</span>}</div>
      <ul className="tree" style={{ padding: 0, marginTop: 10 }}>{roots.map(node)}</ul></div>
    <div className="stack">
      <div className="row between"><h3 style={{ margin: 0 }}>Chi nhánh / địa điểm chấm công</h3>{!ro && <button className="btn primary sm" onClick={() => setBr('new')}>+ Thêm chi nhánh</button>}</div>
      {a.branches.map((b) => <div key={b.id} className="card pad">
        <div className="row between"><div><b>{b.name}</b><div className="small muted">{b.address}</div></div>{!ro && <button className="btn sm" onClick={() => setBr(b)}>Sửa</button>}</div>
        <div style={{ marginTop: 10 }}><MiniMap radius={b.radiusM} w={420} h={150} /></div>
        <div className="row wrap small" style={{ marginTop: 8 }}><span className="badge brand">Bán kính {b.radiusM} m</span>
          <a className="badge" href={osmLink(b.lat, b.lng)} target="_blank" rel="noreferrer">📍 GPS {b.lat.toFixed(5)}, {b.lng.toFixed(5)}</a>
          {b.wifi.map((w) => <span key={w.ssid + w.bssid} className="badge info" title={w.bssid}>📶 {w.ssid}</span>)}<span className="badge">{b.employees} người</span></div></div>)}
      <div className="iso">Nhân viên chấm công được nếu <b>ở trong bán kính</b> <i>hoặc</i> <b>đang bắt wifi công ty</b> (khớp địa chỉ MAC). Ngoài cả hai → vẫn cho chấm nhưng chuyển <b>chờ quản lý duyệt</b>.</div>
    </div>

    <Dialog open={!!df} onClose={() => setDf(null)} title={df?.mode === 'add' ? `Thêm phòng con của “${df.parent?.name}”` : 'Sửa phòng ban'}
      actions={<><button className="btn" onClick={() => setDf(null)}>Huỷ</button><button className="btn primary" onClick={saveDept} disabled={busy}>{df?.mode === 'add' ? 'Thêm' : 'Lưu'}</button></>}>
      {df && <div className="stack">
        <div className="field"><label>Tên phòng</label><input className="input" autoFocus value={df.name} onChange={(e) => setDf({ ...df, name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && saveDept()} /></div>
        <div className="field"><label>Trưởng phòng</label><select className="input" value={df.headId} onChange={(e) => setDf({ ...df, headId: e.target.value })}>
          <option value="">— Chưa có —</option>{(emps.data || []).map((e) => <option key={e.id} value={e.id}>{e.name} ({e.code})</option>)}</select></div>
      </div>}
    </Dialog>
    {br && <BranchDrawer b={br === 'new' ? null : br} onClose={() => setBr(null)} onSaved={async () => { await a.refreshRefs(); setBr(null); }} />}
  </div>;
}

function BranchDrawer({ b, onClose, onSaved }: { b: Branch | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast(); const confirm = useConfirm();
  const [v, setV] = useState({ name: b?.name || '', address: b?.address || '', lat: String(b?.lat ?? 10.7769), lng: String(b?.lng ?? 106.7009), radiusM: b?.radiusM ?? 100,
    wifi: (b?.wifi || []).map((w) => w.ssid + ' | ' + w.bssid).join('\n') });
  const [busy, setBusy] = useState(false);
  function here() {
    if (!navigator.geolocation) { toast('Trình duyệt không hỗ trợ GPS', 'bad'); return; }
    navigator.geolocation.getCurrentPosition((p) => { setV((x) => ({ ...x, lat: p.coords.latitude.toFixed(6), lng: p.coords.longitude.toFixed(6) })); toast('Đã lấy vị trí', 'ok'); }, () => toast('Không lấy được vị trí (chưa cho phép?)', 'bad'));
  }
  async function save() {
    const lat = Number(v.lat), lng = Number(v.lng);
    if (!v.name.trim()) { toast('Nhập tên chi nhánh', 'bad'); return; }
    if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || v.lat.trim() === '' || v.lng.trim() === '') { toast('Vĩ độ / kinh độ không hợp lệ', 'bad'); return; }
    const wifi = v.wifi.split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((x) => x[0]).map(([ssid, bssid]) => ({ ssid, bssid: bssid || '' }));
    const body = { name: v.name.trim(), address: v.address.trim(), lat, lng, radiusM: Number(v.radiusM), wifi };
    setBusy(true);
    try { if (b) await api('/branches/' + b.id, { method: 'PATCH', body }); else await api('/branches', { body }); toast('Đã lưu chi nhánh', 'ok'); onSaved(); }
    catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }
  async function del() {
    if (!b || !(await confirm({ title: `Xoá chi nhánh “${b.name}”?`, danger: true, ok: 'Xoá' }))) return;
    try { await api('/branches/' + b.id, { method: 'DELETE' }); toast('Đã xoá', 'ok'); onSaved(); } catch (e: any) { toast(e.message, 'bad'); }
  }
  return <Drawer open title={b ? 'Sửa chi nhánh' : 'Thêm chi nhánh'} onClose={onClose}
    footer={<>{b && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={del}>Xoá</button>}<button className="btn" onClick={onClose}>Huỷ</button><button className="btn primary" onClick={save} disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</button></>}>
    <div className="stack">
      <div className="field"><label>Tên chi nhánh</label><input className="input" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></div>
      <div className="field"><label>Địa chỉ</label><input className="input" value={v.address} onChange={(e) => setV({ ...v, address: e.target.value })} /></div>
      <div className="grid2"><div className="field"><label>Vĩ độ (lat)</label><input className="input" value={v.lat} onChange={(e) => setV({ ...v, lat: e.target.value })} /></div>
        <div className="field"><label>Kinh độ (lng)</label><input className="input" value={v.lng} onChange={(e) => setV({ ...v, lng: e.target.value })} /></div></div>
      <div className="row"><button className="btn sm" onClick={here}>📍 Lấy vị trí hiện tại của tôi</button>
        {isFinite(Number(v.lat)) && isFinite(Number(v.lng)) && <a className="small" href={osmLink(Number(v.lat), Number(v.lng))} target="_blank" rel="noreferrer">Xem trên bản đồ ↗</a>}</div>
      <div className="field"><label>Bán kính cho phép: <b>{v.radiusM}</b> m</label><input type="range" min={20} max={1000} step={10} value={v.radiusM} onChange={(e) => setV({ ...v, radiusM: Number(e.target.value) })} /></div>
      <MiniMap radius={v.radiusM} w={440} h={170} />
      <div className="field"><label>Wifi công ty (mỗi dòng: tên wifi | địa chỉ MAC của bộ phát)</label>
        <textarea className="input" rows={3} value={v.wifi} onChange={(e) => setV({ ...v, wifi: e.target.value })} placeholder="ANPHAT-Office | a4:2b:b0:1c:3e:10" />
        <span className="small muted">Kiểm cả địa chỉ MAC để tránh nhân viên đặt wifi ở nhà trùng tên.</span></div>
    </div>
  </Drawer>;
}

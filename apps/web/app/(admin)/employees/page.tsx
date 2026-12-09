'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api, download, photoUrl } from '@/lib/api';
import { BranchOptions, DeptOptions, useAdmin } from '@/lib/admin';
import type { Employee, Punch } from '@/lib/types';
import { SalaryTab } from '@/lib/payroll';
import { Avatar, Drawer, ErrorBox, fmtDate, PUNCH_STATUS, Spinner, useConfirm, useLoad, useToast, WD } from '@/lib/ui';
import { ContractsTab, DependentsTab, DocsTab } from '@/lib/hr';
import { LeaveTab } from '@/lib/leave';

type Tab = 'info' | 'hist' | 'docs' | 'contracts' | 'deps' | 'salary' | 'leave';
const HR_KEYS = ['idNumber', 'taxCode', 'siNumber', 'bankName', 'bankAccount', 'bankHolder'] as const;

type Filter = { q: string; dept: string; branch: string; status: string };

export default function EmployeesPage() {
  const a = useAdmin(); const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => api<Employee[]>('/employees'), []);
  const [f, setF] = useState<Filter>({ q: '', dept: '', branch: '', status: 'active' });
  const [open, setOpen] = useState<Employee | 'new' | null>(null);
  const [exporting, setExporting] = useState(false);
  // mở thẳng hồ sơ từ link khác (VD bảng cảnh báo hết hạn ở Tổng quan): /employees/?id=…&tab=contracts
  const [initTab, setInitTab] = useState<Tab | undefined>();
  useEffect(() => {
    if (!data) return; const q = new URLSearchParams(location.search); const id = q.get('id'); if (!id) return;
    const e = data.find((x) => x.id === id); if (e) { setInitTab((q.get('tab') as Tab) || undefined); setOpen(e); }
    history.replaceState(null, '', location.pathname);
  }, [data]);

  const list = useMemo(() => {
    const q = f.q.trim().toLowerCase();
    return (data || []).filter((e) => (!f.status || e.status === f.status) && (!f.dept || e.departmentId === f.dept) && (!f.branch || e.branchId === f.branch)
      && (!q || `${e.name} ${e.code} ${e.phone} ${e.email || ''}`.toLowerCase().includes(q)));
  }, [data, f]);

  async function exportXlsx() {
    setExporting(true);
    try { await download('/employees/export/xlsx', 'nhan-vien.xlsx'); toast('Đã xuất file Excel', 'ok'); } catch (e: any) { toast(e.message, 'bad'); } finally { setExporting(false); }
  }

  return <>
    <div className="toolbar">
      <input className="input" placeholder="Tìm tên, mã NV, SĐT…" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} style={{ minWidth: 240 }} aria-label="Tìm nhân viên" />
      <select className="input" value={f.dept} onChange={(e) => setF({ ...f, dept: e.target.value })} aria-label="Lọc phòng ban"><DeptOptions all /></select>
      <select className="input" value={f.branch} onChange={(e) => setF({ ...f, branch: e.target.value })} aria-label="Lọc chi nhánh"><BranchOptions all /></select>
      <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} aria-label="Lọc trạng thái">
        <option value="active">Đang làm</option><option value="off">Đã nghỉ việc</option><option value="">Tất cả</option></select>
      <span className="muted small">{data ? list.length + ' người' : ''}</span>
      <div className="grow" />
      <button className="btn" onClick={exportXlsx} disabled={exporting}>{exporting ? 'Đang xuất…' : '⬇ Xuất Excel'}</button>
      {a.isAdmin && <><Link className="btn" href="/import/">📥 Nhập từ Excel</Link><button className="btn primary" onClick={() => setOpen('new')}>+ Thêm nhân viên</button></>}
    </div>
    {error && <ErrorBox error={error} retry={reload} />}
    {loading && !data ? <Spinner /> :
      <div className="card tbl-wrap"><table className="table"><thead><tr><th>Nhân viên</th><th>Chức vụ / phòng ban</th><th>Chi nhánh</th><th>SĐT</th><th>Vai trò</th><th>Trạng thái</th></tr></thead>
        <tbody>{list.length ? list.map((e) => <tr key={e.id} style={{ cursor: 'pointer' }} onClick={() => setOpen(e)}>
          <td><div className="row"><Avatar e={e} /><div><b>{e.name}</b><div className="small muted">{e.code}</div></div></div></td>
          <td>{e.title}<div className="small muted">{a.deptName(e.departmentId)}</div></td>
          <td className="small">{a.branchName(e.branchId)}</td>
          <td className="nowrap">{e.phone}</td>
          <td>{e.role === 'admin' ? <span className="badge brand">Admin</span> : e.role === 'manager' ? <span className="badge info">Quản lý</span> : <span className="badge">Nhân viên</span>}</td>
          <td>{e.status === 'active' ? (e.appActivatedAt ? <span className="badge ok">Đã cài app</span> : <span className="badge warn">Chưa kích hoạt</span>) : <span className="badge">Đã nghỉ việc</span>}</td>
        </tr>) : <tr><td colSpan={6} className="empty">Không có nhân viên phù hợp bộ lọc.</td></tr>}</tbody></table></div>}
    {open && <EmpDrawer emp={open === 'new' ? null : open} all={data || []} initTab={initTab} onClose={() => { setOpen(null); setInitTab(undefined); }} onSaved={() => { reload(); a.refreshRefs(); }} />}
  </>;
}

const blank = (a: ReturnType<typeof useAdmin>, n: number): Partial<Employee> => ({
  code: a.tenant.code.slice(0, 2) + String(n + 1).padStart(4, '0'), name: '', gender: 'Nam', phone: '', email: '', dob: '', title: '',
  departmentId: a.deptTree[1]?.d.id || a.deptTree[0]?.d.id, branchId: a.branches[0]?.id, joinedAt: new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10),
  status: 'active', role: 'staff', defaultShiftId: a.shifts.find((s) => s.code === 'HC')?.id || a.shifts[0]?.id || null, daysOff: [0],
});

function EmpDrawer({ emp, all, initTab, onClose, onSaved }: { emp: Employee | null; all: Employee[]; initTab?: Tab; onClose: () => void; onSaved: () => void }) {
  const a = useAdmin(); const toast = useToast(); const confirm = useConfirm();
  const isNew = !emp; const ro = !a.isAdmin;
  const [v, setV] = useState<Partial<Employee>>(() => emp ? { ...emp } : blank(a, all.length));
  const [tab, setTab] = useState<Tab>(initTab && emp && (a.isAdmin || initTab === 'hist' || initTab === 'leave') ? initTab : 'info');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [actCode, setActCode] = useState<string | null>(null);
  const [webPw, setWebPw] = useState<{ password: string; login: string } | null>(null);
  const [hist, setHist] = useState<Punch[] | null>(null);

  useEffect(() => { if (emp && a.isAdmin) api<Employee>('/employees/' + emp.id).then((r) => { setActCode(r.activationCode ?? null); setV((x) => ({ ...x, ...Object.fromEntries(HR_KEYS.map((k) => [k, r[k] ?? ''])) })); }).catch(() => {}); }, [emp, a.isAdmin]);
  useEffect(() => { if (tab === 'hist' && emp && !hist) api<Punch[]>(`/punches?status=all&employeeId=${emp.id}`).then((r) => setHist(r.slice(0, 20))).catch((e) => toast(e.message, 'bad')); }, [tab, emp, hist, toast]);

  const set = <K extends keyof Employee>(k: K, val: Employee[K]) => setV((x) => ({ ...x, [k]: val }));
  const inp = (k: keyof Employee, type = 'text') => <input className="input" type={type} value={(v[k] as string) ?? ''} disabled={ro} onChange={(e) => set(k, e.target.value as never)} />;

  async function save() {
    setErr(null);
    const body = { code: v.code?.trim(), name: v.name?.trim(), gender: v.gender, phone: v.phone?.trim(), email: v.email?.trim() || '', dob: v.dob || null, departmentId: v.departmentId, branchId: v.branchId,
      title: v.title?.trim() || 'Nhân viên', joinedAt: v.joinedAt || null, status: v.status, role: v.role, defaultShiftId: v.defaultShiftId || null, daysOff: v.daysOff || [],
      // thuế / ngân hàng: chỉ admin gửi (quản lý không thấy, API cũng chặn)
      ...(a.isAdmin ? Object.fromEntries(HR_KEYS.filter((k) => v[k] !== undefined).map((k) => [k, String(v[k] ?? '').trim()])) : {}) };
    if (!body.code || !body.name) { setErr('Cần nhập mã và họ tên'); return; }
    if (!/^0\d{9}$/.test((body.phone || '').replace(/\D/g, ''))) { setErr('SĐT phải có 10 số, bắt đầu bằng 0'); return; }
    setBusy(true);
    try {
      if (isNew) { const r = await api<Employee>('/employees', { body }); toast('Đã thêm ' + r.name, 'ok'); onSaved(); setActCode(r.activationCode ?? null);
        await confirm({ title: 'Đã thêm nhân viên', ok: 'Xong', cancel: null, body: <ActivationInfo code={r.activationCode || ''} tenant={a.tenant.code} phone={r.phone} /> }); onClose(); }
      else { await api('/employees/' + emp!.id, { method: 'PATCH', body }); toast('Đã lưu', 'ok'); onSaved(); onClose(); }
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  async function quit() {
    if (!emp) return;
    const off = emp.status === 'active';
    if (!(await confirm({ title: off ? 'Cho nghỉ việc?' : 'Cho đi làm lại?', danger: off, ok: 'Xác nhận', body: off ? <p><b>{emp.name}</b> sẽ không đăng nhập app được nữa. Lịch sử chấm công vẫn được giữ.</p> : <p>Mở lại tài khoản cho <b>{emp.name}</b>.</p> }))) return;
    try { await api('/employees/' + emp.id, { method: 'PATCH', body: { status: off ? 'off' : 'active' } }); toast('Đã cập nhật', 'ok'); onSaved(); onClose(); } catch (e: any) { toast(e.message, 'bad'); }
  }
  async function resetApp() {
    if (!emp || !(await confirm({ title: 'Cấp lại mã kích hoạt app?', ok: 'Cấp lại', body: <p>Máy cũ của <b>{emp.name}</b> sẽ bị đăng xuất, mật khẩu app bị xoá. Nhân viên dùng mã mới để kích hoạt lại.</p> }))) return;
    try { const r = await api<{ activationCode: string }>(`/employees/${emp.id}/reset-app`, { method: 'POST' }); setActCode(r.activationCode); toast('Đã cấp mã mới', 'ok'); onSaved(); } catch (e: any) { toast(e.message, 'bad'); }
  }
  async function setWeb() {
    if (!emp || !(await confirm({ title: 'Đặt mật khẩu web mới?', ok: 'Tạo mật khẩu', body: <p>Tạo mật khẩu ngẫu nhiên cho <b>{emp.name}</b> đăng nhập web quản trị. Mật khẩu cũ (nếu có) hết hiệu lực.</p> }))) return;
    try { const r = await api<{ password: string; login: string }>(`/employees/${emp.id}/web-password`, { method: 'POST' }); setWebPw(r); } catch (e: any) { toast(e.message, 'bad'); }
  }

  const footer = ro || tab === 'docs' || tab === 'contracts' || tab === 'deps' || tab === 'salary' || tab === 'leave' ? <button className="btn" onClick={onClose}>Đóng</button> : <>
    {!isNew && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={quit}>{emp!.status === 'active' ? 'Cho nghỉ việc' : 'Cho đi làm lại'}</button>}
    <button className="btn" onClick={onClose}>Huỷ</button><button className="btn primary" onClick={save} disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</button></>;

  return <Drawer open title={isNew ? 'Thêm nhân viên' : 'Hồ sơ nhân viên'} onClose={onClose} footer={footer} wide>
    {emp && <div className="row" style={{ marginBottom: 14 }}><Avatar e={emp} size={52} /><div><h3 style={{ margin: 0 }}>{emp.name}</h3><span className="muted">{emp.code} · {emp.title}</span></div></div>}
    <div className="tabs"><button className={tab === 'info' ? 'on' : ''} onClick={() => setTab('info')}>Hồ sơ</button>
      {!isNew && a.isAdmin && <><button className={tab === 'docs' ? 'on' : ''} onClick={() => setTab('docs')}>Giấy tờ</button>
        <button className={tab === 'contracts' ? 'on' : ''} onClick={() => setTab('contracts')}>Hợp đồng</button>
        <button className={tab === 'deps' ? 'on' : ''} onClick={() => setTab('deps')}>Người phụ thuộc</button>
        <button className={tab === 'salary' ? 'on' : ''} onClick={() => setTab('salary')}>Lương</button></>}
      {!isNew && <button id="tab-leave" className={tab === 'leave' ? 'on' : ''} onClick={() => setTab('leave')}>Nghỉ phép</button>}
      {!isNew && <button className={tab === 'hist' ? 'on' : ''} onClick={() => setTab('hist')}>Chấm công gần đây</button>}</div>
    {emp && tab === 'leave' && <LeaveTab emp={emp} />}
    {emp && tab === 'docs' && <DocsTab emp={emp} />}
    {emp && tab === 'contracts' && <ContractsTab emp={emp} />}
    {emp && tab === 'deps' && <DependentsTab emp={emp} />}
    {emp && tab === 'salary' && a.isAdmin && <SalaryTab emp={emp} />}
    {tab === 'info' ? <div className="stack">
      <div className="grid2"><div className="field"><label>Mã nhân viên *</label>{inp('code')}</div><div className="field"><label>Họ tên *</label>{inp('name')}</div></div>
      <div className="grid2"><div className="field"><label>Số điện thoại * (dùng để đăng nhập app)</label>{inp('phone', 'tel')}</div><div className="field"><label>Email</label>{inp('email', 'email')}</div></div>
      <div className="grid2"><div className="field"><label>Giới tính</label><select className="input" value={v.gender} disabled={ro} onChange={(e) => set('gender', e.target.value as Employee['gender'])}><option>Nam</option><option>Nữ</option></select></div>
        <div className="field"><label>Ngày sinh</label>{inp('dob', 'date')}</div></div>
      <div className="grid2"><div className="field"><label>Phòng ban *</label><select className="input" value={v.departmentId} disabled={ro} onChange={(e) => set('departmentId', e.target.value)}><DeptOptions /></select></div>
        <div className="field"><label>Chức vụ</label>{inp('title')}</div></div>
      <div className="grid2"><div className="field"><label>Chi nhánh chấm công *</label><select className="input" value={v.branchId} disabled={ro} onChange={(e) => set('branchId', e.target.value)}><BranchOptions /></select></div>
        <div className="field"><label>Ngày vào làm</label>{inp('joinedAt', 'date')}</div></div>
      <div className="grid2"><div className="field"><label>Vai trò trong phần mềm</label><select className="input" value={v.role} disabled={ro} onChange={(e) => set('role', e.target.value as Employee['role'])}>
        <option value="staff">Nhân viên</option><option value="manager">Quản lý (duyệt công phòng mình)</option><option value="admin">Admin công ty</option></select></div>
        <div className="field"><label>Trạng thái</label><select className="input" value={v.status} disabled={ro} onChange={(e) => set('status', e.target.value as Employee['status'])}><option value="active">Đang làm</option><option value="off">Đã nghỉ việc (khoá app)</option></select></div></div>
      <div className="grid2"><div className="field"><label>Ca mặc định</label><select className="input" value={v.defaultShiftId || ''} disabled={ro} onChange={(e) => set('defaultShiftId', e.target.value || null)}>
        <option value="">— Không có ca —</option>{a.shifts.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name} ({s.start}–{s.end})</option>)}</select></div>
        <div className="field"><label>Ngày nghỉ hằng tuần</label><div className="dow">{[1, 2, 3, 4, 5, 6, 0].map((d) => { const on = (v.daysOff || []).includes(d); return <label key={d} className={on ? 'on' : ''}><input type="checkbox" checked={on} disabled={ro} onChange={() => set('daysOff', on ? (v.daysOff || []).filter((x) => x !== d) : [...(v.daysOff || []), d].sort())} />{WD[d]}</label>; })}</div></div></div>
      {a.isAdmin && <div className="card pad stack" style={{ boxShadow: 'none' }}>
        <b>Thuế &amp; ngân hàng</b>
        <div className="grid2"><div className="field"><label>CCCD (12 số)</label>{inp('idNumber')}</div><div className="field"><label>Mã số thuế cá nhân</label>{inp('taxCode')}</div></div>
        <div className="grid2"><div className="field"><label>Số sổ BHXH (10 số)</label>{inp('siNumber')}</div><div className="field"><label>Ngân hàng</label>{inp('bankName')}</div></div>
        <div className="grid2"><div className="field"><label>Số tài khoản</label>{inp('bankAccount')}</div><div className="field"><label>Chủ tài khoản</label>{inp('bankHolder')}</div></div>
        <div className="small muted">Dùng cho tính lương, nộp thuế TNCN và BHXH. Chỉ admin công ty xem được.</div>
      </div>}
      {err && <div className="err-box">{err}</div>}
      {emp && a.isAdmin && <div className="card pad stack" style={{ boxShadow: 'none' }}>
        <div className="row between"><b>App điện thoại</b>{emp.appActivatedAt ? <span className="badge ok">Đã kích hoạt {fmtDate(emp.appActivatedAt.slice(0, 10))}</span> : <span className="badge warn">Chưa kích hoạt</span>}</div>
        {actCode ? <ActivationInfo code={actCode} tenant={a.tenant.code} phone={emp.phone} /> : <div className="small muted">{emp.appActivatedAt ? 'Nhân viên đã kích hoạt app. Đổi máy / quên mật khẩu → cấp lại mã.' : 'Chưa có mã kích hoạt.'}</div>}
        <div className="row wrap"><button className="btn sm" onClick={resetApp}>↻ Cấp lại mã kích hoạt app</button>
          {emp.role !== 'staff' && <button className="btn sm" onClick={setWeb}>🔑 Đặt mật khẩu web quản trị</button>}</div>
        {webPw && <div className="iso">Đăng nhập web: mã công ty <b>{a.tenant.code}</b> · tài khoản <b>{webPw.login}</b> · mật khẩu <code style={{ fontSize: 15 }}>{webPw.password}</code><div className="small muted">Mật khẩu chỉ hiện một lần — hãy gửi ngay cho người dùng.</div></div>}
      </div>}
    </div> : tab === 'hist' && <div>{!hist ? <Spinner /> : hist.length ? hist.map((r) => <div key={r.id} className="rec">
      {r.hasPhoto ? <img src={photoUrl(r.id)} alt="ảnh chấm công" className="photo" loading="lazy" /> : <div className="photo" style={{ width: 72, height: 90, borderRadius: 8 }} />}
      <div className="grow"><b>{r.type === 'in' ? 'Vào ca' : 'Ra ca'} {r.time}</b> · {fmtDate(r.workDate)}
        <div className="small muted">{a.branchName(r.branchId)} · {r.distanceM != null ? `cách ${r.distanceM} m` : 'không có GPS'} · wifi: {r.wifiSsid || 'không'}</div>
        <span className={'badge ' + PUNCH_STATUS[r.status][1]}>{PUNCH_STATUS[r.status][0]}</span>{r.note && <span className="small muted"> 💬 {r.note}</span>}</div></div>)
      : <div className="empty">Chưa có dữ liệu chấm công.</div>}</div>}
  </Drawer>;
}

function ActivationInfo({ code, tenant, phone }: { code: string; tenant: string; phone: string }) {
  return <div className="stack"><div className="codebox">{code}</div>
    <div className="small muted">Nhân viên mở app, nhập mã công ty <b>{tenant}</b> + SĐT <b>{phone}</b> + mã kích hoạt này rồi đặt mật khẩu.</div></div>;
}

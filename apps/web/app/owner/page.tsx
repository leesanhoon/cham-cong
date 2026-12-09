'use client';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, getToken, setToken } from '@/lib/api';
import type { OwnerTenant } from '@/lib/types';
import { Dialog, ErrorBox, fmtDate, PLAN_LABEL, Spinner, useConfirm, useToast } from '@/lib/ui';

type Created = { tenant: { code: string; name: string }; admin: { name: string; phone: string; login: string; tempPassword: string; activationCode: string } };

export default function OwnerPage() {
  const [state, setState] = useState<'checking' | 'login' | 'in'>('checking');
  const [name, setName] = useState('');
  useEffect(() => {
    if (!getToken('owner')) { setState('login'); return; }
    api<{ kind: string; name: string }>('/auth/me', { kind: 'owner', noRedirect: true })
      .then((r) => { if (r.kind === 'owner') { setName(r.name); setState('in'); } else { setToken('owner', null); setState('login'); } })
      .catch(() => { setToken('owner', null); setState('login'); });
  }, []);
  if (state === 'checking') return <Spinner />;
  if (state === 'login') return <OwnerLogin onIn={(n) => { setName(n); setState('in'); }} />;
  return <OwnerHome name={name} onOut={() => { setToken('owner', null); setState('login'); }} />;
}

function OwnerLogin({ onIn }: { onIn: (name: string) => void }) {
  const [email, setEmail] = useState(''); const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null); setBusy(true);
    try { const r = await api<{ token: string; user: { name: string } }>('/auth/owner/login', { body: { email: email.trim(), password: pw }, kind: 'owner', noRedirect: true }); setToken('owner', r.token); onIn(r.user.name); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return <div className="login"><div className="card">
    <div className="row" style={{ marginBottom: 14 }}><div className="logo-lg" style={{ background: 'linear-gradient(135deg,#334155,#0f172a)' }}>CC</div>
      <div><h2 style={{ margin: 0 }}>Chủ hệ thống</h2><span className="small muted">Quản lý các công ty dùng phần mềm</span></div></div>
    <form className="stack" onSubmit={submit}>
      <div className="field"><label htmlFor="ow-email">Email</label><input id="ow-email" className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <div className="field"><label htmlFor="ow-pw">Mật khẩu</label><input id="ow-pw" className="input" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
      {err && <div className="err-box">{err}</div>}
      <button className="btn primary" style={{ width: '100%', height: 42 }} disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
      <div className="small"><Link href="/login/">← Đăng nhập quản trị công ty</Link></div>
    </form>
  </div></div>;
}

function OwnerHome({ name, onOut }: { name: string; onOut: () => void }) {
  const toast = useToast(); const confirm = useConfirm();
  const [list, setList] = useState<OwnerTenant[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [form, setForm] = useState<{ name: string; code: string; plan: string; adminName: string; adminPhone: string; adminEmail: string } | null>(null);
  const [ferr, setFerr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);

  const load = useCallback(() => {
    setErr(null);
    api<OwnerTenant[]>('/owner/tenants', { kind: 'owner' }).then(setList).catch((e) => { if (e.status === 401) onOut(); else setErr(e.message); });
  }, [onOut]);
  useEffect(() => { load(); }, [load]);

  async function create() {
    if (!form) return; setFerr(null); setBusy(true);
    try { const r = await api<Created>('/owner/tenants', { kind: 'owner', body: { ...form, code: form.code.trim().toUpperCase(), adminEmail: form.adminEmail.trim() || undefined } }); setForm(null); setCreated(r); load(); }
    catch (e: any) { setFerr(e.message); } finally { setBusy(false); }
  }
  async function patch(t: OwnerTenant, body: Partial<OwnerTenant>, msg: string) {
    try { await api('/owner/tenants/' + t.id, { kind: 'owner', method: 'PATCH', body }); toast(msg, 'ok'); load(); } catch (e: any) { toast(e.message, 'bad'); }
  }
  async function toggleLock(t: OwnerTenant) {
    const lock = t.status === 'active';
    if (!(await confirm({ title: lock ? `Khoá công ty ${t.code}?` : `Mở khoá ${t.code}?`, danger: lock, ok: lock ? 'Khoá' : 'Mở khoá',
      body: lock ? <p>Toàn bộ nhân viên và admin của <b>{t.name}</b> sẽ không đăng nhập / chấm công được cho tới khi mở khoá. Dữ liệu được giữ nguyên.</p> : <p>Cho <b>{t.name}</b> dùng lại phần mềm.</p> }))) return;
    patch(t, { status: lock ? 'locked' : 'active' }, lock ? 'Đã khoá' : 'Đã mở khoá');
  }

  const ql = q.trim().toLowerCase();
  const rows = (list || []).filter((t) => !ql || (t.name + ' ' + t.code + ' ' + (t.contactName || '') + ' ' + (t.contactPhone || '')).toLowerCase().includes(ql));
  const totalEmp = (list || []).reduce((s, t) => s + t.employees, 0);

  return <div style={{ minHeight: '100vh' }}>
    <header className="otop"><div className="wrapx"><div className="logo-lg" style={{ width: 34, height: 34, background: 'linear-gradient(135deg,#334155,#0f172a)' }}>CC</div>
      <b>Chấm Công · Chủ hệ thống</b><div className="grow" /><span className="small">{name}</span><button className="btn sm" onClick={onOut}>Đăng xuất</button></div></header>
    <div className="wrapx" style={{ paddingTop: 22, paddingBottom: 40 }}>
      {err && <ErrorBox error={err} retry={load} />}
      {!list ? (!err && <Spinner />) : <>
        <div className="owner-stats">
          <div className="card stat"><span className="muted small">Công ty</span><b>{list.length}</b></div>
          <div className="card stat"><span className="muted small">Đang hoạt động</span><b style={{ color: 'var(--ok)' }}>{list.filter((t) => t.status === 'active').length}</b></div>
          <div className="card stat"><span className="muted small">Đang khoá</span><b style={{ color: 'var(--bad)' }}>{list.filter((t) => t.status === 'locked').length}</b></div>
          <div className="card stat"><span className="muted small">Tổng nhân viên</span><b>{totalEmp}</b></div>
        </div>
        <div className="toolbar"><input className="input" placeholder="Tìm tên, mã công ty, người liên hệ…" value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 280 }} aria-label="Tìm công ty" />
          <div className="grow" /><button className="btn primary" onClick={() => { setFerr(null); setForm({ name: '', code: '', plan: 'trial', adminName: '', adminPhone: '', adminEmail: '' }); }}>+ Tạo công ty</button></div>
        <div className="card tbl-wrap"><table className="table"><thead><tr><th>Công ty</th><th>Mã</th><th>Liên hệ</th><th>Nhân viên</th><th>Gói</th><th>Ngày tạo</th><th>Trạng thái</th><th></th></tr></thead>
          <tbody>{rows.map((t) => <tr key={t.id}><td><b>{t.name}</b></td><td><code>{t.code}</code></td><td className="small">{t.contactName}<div className="muted">{t.contactPhone}</div></td><td>{t.employees}</td>
            <td><select className="input" style={{ width: 'auto', height: 32 }} value={t.plan} onChange={(e) => patch(t, { plan: e.target.value as OwnerTenant['plan'] }, 'Đã đổi gói')} aria-label="Gói">
              {Object.entries(PLAN_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
            <td className="nowrap">{fmtDate(t.createdAt)}</td>
            <td>{t.status === 'active' ? <span className="badge ok">Hoạt động</span> : <span className="badge bad">Đã khoá</span>}</td>
            <td className="right"><button className={'btn sm ' + (t.status === 'active' ? 'danger' : 'ok')} onClick={() => toggleLock(t)}>{t.status === 'active' ? 'Khoá' : 'Mở khoá'}</button></td></tr>)}
            {!rows.length && <tr><td colSpan={8} className="empty">Không có công ty.</td></tr>}</tbody></table></div>
      </>}
    </div>

    <Dialog open={!!form} onClose={() => setForm(null)} title="Tạo công ty mới"
      actions={<><button className="btn" onClick={() => setForm(null)}>Huỷ</button><button className="btn primary" onClick={create} disabled={busy}>{busy ? 'Đang tạo…' : 'Tạo công ty'}</button></>}>
      {form && <div className="stack">
        <div className="field"><label>Tên công ty</label><input className="input" autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Công ty TNHH …" /></div>
        <div className="grid2"><div className="field"><label>Mã công ty (3–20 ký tự)</label><input className="input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} placeholder="VD: ANPHAT" /></div>
          <div className="field"><label>Gói</label><select className="input" value={form.plan} onChange={(e) => setForm({ ...form, plan: e.target.value })}>{Object.entries(PLAN_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div></div>
        <div className="grid2"><div className="field"><label>Họ tên admin công ty</label><input className="input" value={form.adminName} onChange={(e) => setForm({ ...form, adminName: e.target.value })} /></div>
          <div className="field"><label>SĐT admin</label><input className="input" type="tel" value={form.adminPhone} onChange={(e) => setForm({ ...form, adminPhone: e.target.value })} /></div></div>
        <div className="field"><label>Email admin (không bắt buộc)</label><input className="input" type="email" value={form.adminEmail} onChange={(e) => setForm({ ...form, adminEmail: e.target.value })} /></div>
        {ferr && <div className="err-box">{ferr}</div>}
      </div>}
    </Dialog>
    <Dialog open={!!created} onClose={() => setCreated(null)} title="Đã tạo công ty" actions={<button className="btn primary" onClick={() => setCreated(null)}>Xong</button>}>
      {created && <div className="stack">
        <p>Gửi thông tin sau cho admin <b>{created.admin.name}</b> của <b>{created.tenant.name}</b>. <b>Mật khẩu tạm chỉ hiện một lần.</b></p>
        <div className="kv"><span>Mã công ty</span><b>{created.tenant.code}</b><span>Tài khoản web</span><b>{created.admin.login}</b>
          <span>Mật khẩu tạm</span><code style={{ fontSize: 16, width: 'fit-content' }}>{created.admin.tempPassword}</code><span>Mã kích hoạt app</span><code style={{ fontSize: 16, width: 'fit-content' }}>{created.admin.activationCode}</code></div>
        <button className="btn sm" style={{ width: 'fit-content' }} onClick={() => { navigator.clipboard?.writeText(`Chấm Công – ${created.tenant.name}\nMã công ty: ${created.tenant.code}\nTài khoản web: ${created.admin.login}\nMật khẩu tạm: ${created.admin.tempPassword}\nMã kích hoạt app: ${created.admin.activationCode}`).then(() => toast('Đã chép', 'ok'), () => toast('Không chép được', 'bad')); }}>📋 Chép thông tin</button>
      </div>}
    </Dialog>
  </div>;
}

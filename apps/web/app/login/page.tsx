'use client';
import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, getToken, setToken } from '@/lib/api';

export default function LoginPage() {
  const [code, setCode] = useState('');
  const [login, setLogin] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    setCode(q.get('cty') || localStorage.getItem('cc_last_tenant') || '');
    if (q.get('expired')) setInfo('Phiên đăng nhập đã hết hạn hoặc tài khoản bị khoá. Vui lòng đăng nhập lại.');
    if (q.get('staff')) setInfo('Tài khoản nhân viên chỉ dùng app điện thoại, không vào được web quản trị.');
    if (!q.get('expired') && getToken('emp')) location.replace('/dashboard/');
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null);
    if (!code.trim() || !login.trim() || !pw) { setErr('Nhập đủ mã công ty, tài khoản và mật khẩu'); return; }
    setBusy(true);
    try {
      const r = await api<{ token: string }>('/auth/admin/login', { body: { tenantCode: code.trim().toUpperCase(), login: login.trim(), password: pw }, noRedirect: true });
      setToken('emp', r.token); localStorage.setItem('cc_last_tenant', code.trim().toUpperCase());
      location.href = '/dashboard/';
    } catch (e: any) { setErr(e.message); setBusy(false); }
  }

  return (
    <div className="login"><div className="card">
      <div className="row" style={{ marginBottom: 14 }}><div className="logo-lg">CC</div>
        <div><h2 style={{ margin: 0 }}>Đăng nhập quản trị</h2><span className="small muted">Dành cho admin và quản lý của công ty</span></div></div>
      <form className="stack" onSubmit={submit}>
        {info && <div className="iso">{info}</div>}
        <div className="field"><label htmlFor="lg-code">Mã công ty</label>
          <input className="input" id="lg-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} style={{ textTransform: 'uppercase' }} autoComplete="organization" placeholder="VD: ANPHAT" />
          <span className="small muted">Mỗi công ty có một mã riêng, do chủ hệ thống cấp.</span></div>
        <div className="field"><label htmlFor="lg-login">SĐT, email hoặc mã nhân viên</label>
          <input className="input" id="lg-login" value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" /></div>
        <div className="field"><label htmlFor="lg-pw">Mật khẩu</label>
          <input className="input" id="lg-pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" /></div>
        {err && <div className="err-box">{err}</div>}
        <button className="btn primary" style={{ width: '100%', height: 42 }} disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
        <div className="row between small"><span className="muted">Quên mật khẩu? Nhờ admin công ty cấp lại.</span><Link href="/owner/">Chủ hệ thống →</Link></div>
        <div className="small" style={{ marginTop: 14, textAlign: 'center' }}><a href="/download/">📱 Tải app chấm công cho nhân viên</a></div>
      </form>
    </div></div>
  );
}

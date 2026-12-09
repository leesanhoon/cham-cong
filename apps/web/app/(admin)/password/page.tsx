'use client';
import { FormEvent, useState } from 'react';
import { api } from '@/lib/api';
import { useAdmin } from '@/lib/admin';
import { useToast } from '@/lib/ui';

export default function PasswordPage() {
  const a = useAdmin(); const toast = useToast();
  const [v, setV] = useState({ old: '', n1: '', n2: '' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null);
    if (v.n1.length < 6) { setErr('Mật khẩu mới ít nhất 6 ký tự'); return; }
    if (v.n1 !== v.n2) { setErr('Nhập lại mật khẩu mới không khớp'); return; }
    setBusy(true);
    try { await api('/auth/password', { body: { oldPassword: v.old, newPassword: v.n1 }, noRedirect: true }); toast('Đã đổi mật khẩu', 'ok'); setV({ old: '', n1: '', n2: '' }); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return <div className="card pad" style={{ maxWidth: 460 }}>
    <h3>Đổi mật khẩu đăng nhập web</h3>
    <p className="muted small">Tài khoản: <b>{a.me.name}</b> ({a.me.code}) · công ty {a.tenant.code}</p>
    <form className="stack" onSubmit={submit}>
      <div className="field"><label htmlFor="pw-old">Mật khẩu hiện tại</label><input id="pw-old" className="input" type="password" autoComplete="current-password" value={v.old} onChange={(e) => setV({ ...v, old: e.target.value })} /></div>
      <div className="field"><label htmlFor="pw-n1">Mật khẩu mới (ít nhất 6 ký tự)</label><input id="pw-n1" className="input" type="password" autoComplete="new-password" value={v.n1} onChange={(e) => setV({ ...v, n1: e.target.value })} /></div>
      <div className="field"><label htmlFor="pw-n2">Nhập lại mật khẩu mới</label><input id="pw-n2" className="input" type="password" autoComplete="new-password" value={v.n2} onChange={(e) => setV({ ...v, n2: e.target.value })} /></div>
      {err && <div className="err-box">{err}</div>}
      <div><button className="btn primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Đổi mật khẩu'}</button></div>
    </form>
  </div>;
}

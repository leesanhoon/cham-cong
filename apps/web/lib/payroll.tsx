'use client';
/* Tiện ích chung cho phần Lương (chỉ admin): định dạng tiền, ô nhập tiền, tab "Lương" trong hồ sơ nhân viên */
import { useState } from 'react';
import { api } from './api';
import type { Employee } from './types';
import { ErrorBox, fmtDate, Spinner, useConfirm, useLoad, useToast } from './ui';

export const vnd = (n: number | null | undefined) => (n == null ? '—' : Math.round(n).toLocaleString('vi-VN'));
export const num2 = (n: number) => (Math.round(n * 100) / 100).toLocaleString('vi-VN');
export const pct = (r: number) => (Math.round(r * 10000) / 100).toLocaleString('vi-VN') + '%';
export const todayVN = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
export const monthLabel = (m: string) => `Tháng ${m.slice(5)}/${m.slice(0, 4)}`;
export const RUN_STATUS: Record<string, [string, string]> = { nhap: ['Nháp', 'warn'], chot: ['Đã chốt', 'info'], da_tra: ['Đã trả', 'ok'] };

/** Ô nhập số tiền: hiển thị 12.000.000, giá trị là số nguyên */
export function MoneyInput({ value, onChange, placeholder, id, disabled }: { value: number | null; onChange: (v: number | null) => void; placeholder?: string; id?: string; disabled?: boolean }) {
  return <input id={id} className="input" inputMode="numeric" disabled={disabled} placeholder={placeholder} value={value == null ? '' : value.toLocaleString('vi-VN')}
    onChange={(e) => { const d = e.target.value.replace(/\D/g, ''); onChange(d ? Math.min(2_000_000_000, Number(d)) : null); }} style={{ textAlign: 'right' }} />;
}

export interface AllowanceType { id: string; name: string; taxable: boolean; taxFreeCap: number | null; insurance: boolean; prorate: boolean; lostIfLateOver: number | null; sortOrder: number; archived: boolean }
interface Profile { id: string; effectiveFrom: string; payType: 'thang' | 'gio'; baseSalary: number; hourlyRate: number; insuranceSalary: number | null; insuranceMode: 'auto' | 'yes' | 'no'; note: string }
interface EAllow { id: string; allowanceTypeId: string; amount: number; effectiveFrom: string; effectiveTo: string | null; note: string }
const INS_MODE: Record<string, string> = { auto: 'Tự động (không đóng khi thử việc / thời vụ < 1 tháng)', yes: 'Luôn đóng', no: 'Không đóng' };

export function SalaryTab({ emp }: { emp: Employee }) {
  const toast = useToast(); const confirm = useConfirm();
  const { data, error, loading, reload } = useLoad(() => api<{ current: Profile | null; profiles: Profile[]; allowances: EAllow[]; allowanceTypes: AllowanceType[] }>(`/employees/${emp.id}/salary`), [emp.id]);
  const [pf, setPf] = useState<Omit<Profile, 'id'> | null>(null);
  const [af, setAf] = useState<{ allowanceTypeId: string; amount: number | null; effectiveFrom: string; effectiveTo: string; note: string } | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  if (error) return <ErrorBox error={error} retry={reload} />;
  if (loading && !data) return <Spinner />;
  const d = data!; const tName = (id: string) => d.allowanceTypes.find((t) => t.id === id)?.name ?? '?';
  const today = todayVN(); const firstOfMonth = today.slice(0, 8) + '01';
  const activeAllow = d.allowances.filter((a) => a.effectiveFrom <= today && (!a.effectiveTo || a.effectiveTo >= today));

  async function saveProfile() {
    if (!pf) return; setErr(null); setBusy(true);
    try { await api(`/employees/${emp.id}/salary-profiles`, { body: pf }); toast('Đã lưu thay đổi lương', 'ok'); setPf(null); reload(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  async function saveAllow() {
    if (!af) return; setErr(null); setBusy(true);
    try { await api(`/employees/${emp.id}/allowances`, { body: { ...af, amount: af.amount ?? 0, effectiveTo: af.effectiveTo || null } }); toast('Đã thêm phụ cấp', 'ok'); setAf(null); reload(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  async function delProfile(p: Profile) {
    if (!(await confirm({ title: 'Xoá mức lương này?', danger: true, ok: 'Xoá', body: <p>Hiệu lực từ {fmtDate(p.effectiveFrom)}. Bảng lương đã chốt không bị ảnh hưởng (đã lưu bản chụp).</p> }))) return;
    try { await api('/salary-profiles/' + p.id, { method: 'DELETE' }); reload(); } catch (e: any) { toast(e.message, 'bad'); }
  }
  async function stopAllow(a: EAllow) {
    const end = new Date(Date.parse(firstOfMonth) - 864e5).toISOString().slice(0, 10);
    if (!(await confirm({ title: `Ngừng phụ cấp ${tName(a.allowanceTypeId)}?`, ok: 'Ngừng', body: <p>Phụ cấp sẽ kết thúc ngày <b>{fmtDate(end < a.effectiveFrom ? a.effectiveFrom : end)}</b>.</p> }))) return;
    try { await api('/employee-allowances/' + a.id, { method: 'PATCH', body: { effectiveTo: end < a.effectiveFrom ? a.effectiveFrom : end } }); reload(); } catch (e: any) { toast(e.message, 'bad'); }
  }
  async function delAllow(a: EAllow) {
    if (!(await confirm({ title: 'Xoá dòng phụ cấp?', danger: true, ok: 'Xoá' }))) return;
    try { await api('/employee-allowances/' + a.id, { method: 'DELETE' }); reload(); } catch (e: any) { toast(e.message, 'bad'); }
  }
  const c = d.current;
  return <div className="stack" id="salary-tab">
    <div className="card pad" style={{ boxShadow: 'none' }}>
      <div className="row between"><b>Lương hiện tại</b>{!pf && <button className="btn primary sm" onClick={() => { setErr(null); setPf({ effectiveFrom: firstOfMonth, payType: c?.payType ?? 'thang', baseSalary: c?.baseSalary ?? 0, hourlyRate: c?.hourlyRate ?? 0, insuranceSalary: c?.insuranceSalary ?? null, insuranceMode: c?.insuranceMode ?? 'auto', note: '' }); }}>+ Thay đổi lương</button>}</div>
      {c ? <div className="grid2" style={{ marginTop: 10 }}>
        <div><div className="small muted">Hình thức</div><b>{c.payType === 'gio' ? 'Lương giờ' : 'Lương tháng'}</b></div>
        <div><div className="small muted">{c.payType === 'gio' ? 'Lương giờ' : 'Lương cơ bản'}</div><b style={{ fontSize: 18 }}>{vnd(c.payType === 'gio' ? c.hourlyRate : c.baseSalary)} đ{c.payType === 'gio' ? '/giờ' : '/tháng'}</b></div>
        <div><div className="small muted">Lương đóng bảo hiểm</div><b>{c.insuranceSalary != null ? vnd(c.insuranceSalary) + ' đ' : 'Theo lương cơ bản + phụ cấp tính BH'}</b></div>
        <div><div className="small muted">Bảo hiểm</div><b>{INS_MODE[c.insuranceMode]}</b></div>
        <div><div className="small muted">Hiệu lực từ</div>{fmtDate(c.effectiveFrom)}</div>
        <div><div className="small muted">Phụ cấp đang hưởng / tháng</div><b>{vnd(activeAllow.reduce((t, a) => t + a.amount, 0))} đ</b></div>
      </div> : <div className="empty">Chưa có hồ sơ lương — nhân viên sẽ không có trong bảng lương.</div>}
    </div>
    {pf && <div className="card pad stack" style={{ boxShadow: 'none', borderColor: 'var(--brand)' }}>
      <b>Thay đổi lương (lưu lịch sử)</b>
      <div className="grid2">
        <div className="field"><label>Hiệu lực từ ngày</label><input className="input" type="date" value={pf.effectiveFrom} onChange={(e) => setPf({ ...pf, effectiveFrom: e.target.value })} /></div>
        <div className="field"><label>Hình thức trả lương</label><select className="input" value={pf.payType} onChange={(e) => setPf({ ...pf, payType: e.target.value as 'thang' | 'gio' })}><option value="thang">Lương tháng (theo công)</option><option value="gio">Lương giờ</option></select></div>
        {pf.payType === 'thang' ? <div className="field"><label>Lương cơ bản (đ/tháng)</label><MoneyInput id="sal-base" value={pf.baseSalary || null} onChange={(v) => setPf({ ...pf, baseSalary: v ?? 0 })} /></div>
          : <div className="field"><label>Lương giờ (đ/giờ)</label><MoneyInput id="sal-hourly" value={pf.hourlyRate || null} onChange={(v) => setPf({ ...pf, hourlyRate: v ?? 0 })} /></div>}
        <div className="field"><label>Lương đóng BH (để trống = theo lương)</label><MoneyInput value={pf.insuranceSalary} onChange={(v) => setPf({ ...pf, insuranceSalary: v })} placeholder="Theo lương cơ bản" /></div>
        <div className="field"><label>Đóng bảo hiểm</label><select className="input" value={pf.insuranceMode} onChange={(e) => setPf({ ...pf, insuranceMode: e.target.value as any })}>{Object.entries(INS_MODE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="field"><label>Ghi chú</label><input className="input" value={pf.note} onChange={(e) => setPf({ ...pf, note: e.target.value })} placeholder="VD: Tăng lương sau thử việc" /></div>
      </div>
      <p className="small muted" style={{ margin: 0 }}>Nếu đổi giữa tháng, bảng lương tháng đó dùng mức có hiệu lực vào <b>ngày cuối tháng</b>.</p>
      {err && <div className="err-box">{err}</div>}
      <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={() => setPf(null)}>Huỷ</button><button className="btn primary" disabled={busy} onClick={saveProfile}>{busy ? 'Đang lưu…' : 'Lưu'}</button></div>
    </div>}
    <div>
      <div className="row between"><b>Phụ cấp</b>{!af && <button className="btn sm" onClick={() => { setErr(null); setAf({ allowanceTypeId: d.allowanceTypes.filter((t) => !t.archived)[0]?.id ?? '', amount: null, effectiveFrom: firstOfMonth, effectiveTo: '', note: '' }); }}>+ Thêm phụ cấp</button>}</div>
      {af && <div className="card pad stack" style={{ boxShadow: 'none', marginTop: 8 }}>
        <div className="grid2">
          <div className="field"><label>Loại phụ cấp</label><select className="input" value={af.allowanceTypeId} onChange={(e) => setAf({ ...af, allowanceTypeId: e.target.value })}>{d.allowanceTypes.filter((t) => !t.archived).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
          <div className="field"><label>Số tiền / tháng</label><MoneyInput value={af.amount} onChange={(v) => setAf({ ...af, amount: v })} /></div>
          <div className="field"><label>Từ ngày</label><input className="input" type="date" value={af.effectiveFrom} onChange={(e) => setAf({ ...af, effectiveFrom: e.target.value })} /></div>
          <div className="field"><label>Đến ngày (để trống = không thời hạn)</label><input className="input" type="date" value={af.effectiveTo} onChange={(e) => setAf({ ...af, effectiveTo: e.target.value })} /></div>
        </div>
        <p className="small muted" style={{ margin: 0 }}>Nếu đang có phụ cấp cùng loại, dòng cũ tự kết thúc trước ngày bắt đầu mới.</p>
        {err && <div className="err-box">{err}</div>}
        <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={() => setAf(null)}>Huỷ</button><button className="btn primary" disabled={busy || !af.amount} onClick={saveAllow}>Lưu phụ cấp</button></div>
      </div>}
      <table className="table" style={{ marginTop: 8 }}><thead><tr><th>Loại</th><th className="right">Số tiền</th><th>Hiệu lực</th><th /></tr></thead>
        <tbody>{d.allowances.length ? d.allowances.map((a) => { const on = a.effectiveFrom <= today && (!a.effectiveTo || a.effectiveTo >= today); return <tr key={a.id} style={on ? undefined : { opacity: 0.55 }}>
          <td>{tName(a.allowanceTypeId)}</td><td className="right">{vnd(a.amount)}</td><td className="small">{fmtDate(a.effectiveFrom)} – {a.effectiveTo ? fmtDate(a.effectiveTo) : 'nay'}</td>
          <td className="right nowrap">{on && !a.effectiveTo && <button className="btn sm ghost" onClick={() => stopAllow(a)}>Ngừng</button>}<button className="btn sm ghost" onClick={() => delAllow(a)}>Xoá</button></td></tr>; })
          : <tr><td colSpan={4} className="empty">Chưa có phụ cấp.</td></tr>}</tbody></table>
    </div>
    <div>
      <b>Lịch sử lương</b>
      <table className="table" style={{ marginTop: 8 }}><thead><tr><th>Từ ngày</th><th>Hình thức</th><th className="right">Lương</th><th className="right">Lương đóng BH</th><th>Ghi chú</th><th /></tr></thead>
        <tbody>{d.profiles.map((p) => <tr key={p.id}><td>{fmtDate(p.effectiveFrom)}</td><td>{p.payType === 'gio' ? 'Giờ' : 'Tháng'}</td><td className="right">{vnd(p.payType === 'gio' ? p.hourlyRate : p.baseSalary)}</td><td className="right">{p.insuranceSalary != null ? vnd(p.insuranceSalary) : '—'}</td><td className="small muted">{p.note}</td>
          <td className="right"><button className="btn sm ghost" onClick={() => delProfile(p)}>Xoá</button></td></tr>)}
          {!d.profiles.length && <tr><td colSpan={6} className="empty">Chưa có.</td></tr>}</tbody></table>
    </div>
  </div>;
}

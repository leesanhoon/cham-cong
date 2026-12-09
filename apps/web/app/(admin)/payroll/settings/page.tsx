'use client';
import { useEffect, useState } from 'react';
import type { PayrollSettingsData } from '@cc/shared';
import { api } from '@/lib/api';
import { useAdmin } from '@/lib/admin';
import { ErrorBox, fmtDate, Spinner, useConfirm, useLoad, useToast, WD_FULL } from '@/lib/ui';
import { AllowanceType, MoneyInput, pct, todayVN, vnd } from '@/lib/payroll';

interface S { month: string; current: PayrollSettingsData; currentFrom: string | null; history: { id: string; effectiveFrom: string; data: PayrollSettingsData }[]; allowanceTypes: AllowanceType[]; holidays: { id: string; date: string; name: string; paid: boolean }[]; branches: { id: string; name: string; address: string; region: number }[] }

/** Ô nhập tỷ lệ % (lưu dạng 0.08) */
function Pct({ value, onChange, id }: { value: number; onChange: (v: number) => void; id?: string }) {
  const [t, setT] = useState(String(Math.round(value * 10000) / 100).replace('.', ','));
  useEffect(() => { setT(String(Math.round(value * 10000) / 100).replace('.', ',')); }, [value]);
  return <div className="row" style={{ gap: 4 }}><input id={id} className="input" style={{ textAlign: 'right' }} value={t} onChange={(e) => setT(e.target.value)} onBlur={() => { const n = Number(t.replace(',', '.')); if (Number.isFinite(n) && n >= 0) onChange(Math.round(n * 100) / 10000); else setT(String(value * 100)); }} /><span>%</span></div>;
}

export default function PayrollSettingsPage() {
  const toast = useToast(); const confirm = useConfirm(); const a = useAdmin();
  const { data, error, loading, reload } = useLoad(() => api<S>('/payroll/settings'), []);
  const [tab, setTab] = useState<'rates' | 'allow' | 'hol' | 'branch'>('rates');
  const [s, setS] = useState<PayrollSettingsData | null>(null); const [eff, setEff] = useState(todayVN().slice(0, 8) + '01'); const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) { setS(data.current); setEff(data.currentFrom ?? todayVN().slice(0, 8) + '01'); } }, [data]);
  const [nt, setNt] = useState<Partial<AllowanceType> | null>(null);
  const [nh, setNh] = useState({ date: '', name: '' });
  if (error) return <ErrorBox error={error} retry={reload} />;
  if (loading && !data || !s) return <Spinner />;
  const d = data!;
  const set = (p: Partial<PayrollSettingsData>) => setS({ ...s, ...p });

  async function save() {
    setBusy(true); try { await api('/payroll/settings', { body: { effectiveFrom: eff, data: s } }); toast('Đã lưu cài đặt có hiệu lực từ ' + fmtDate(eff), 'ok'); reload(); } catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }
  async function saveType(t: Partial<AllowanceType>) {
    try { if (t.id) await api('/allowance-types/' + t.id, { method: 'PATCH', body: { name: t.name, taxable: t.taxable, taxFreeCap: t.taxFreeCap ?? null, insurance: t.insurance, prorate: t.prorate, lostIfLateOver: t.lostIfLateOver ?? null } });
      else await api('/allowance-types', { body: { name: t.name, taxable: t.taxable ?? true, taxFreeCap: t.taxFreeCap ?? null, insurance: t.insurance ?? false, prorate: t.prorate ?? false, lostIfLateOver: t.lostIfLateOver ?? null, sortOrder: 10 } });
      toast('Đã lưu loại phụ cấp', 'ok'); setNt(null); reload(); } catch (e: any) { toast(e.message, 'bad'); }
  }
  async function delType(t: AllowanceType) {
    if (!(await confirm({ title: `Xoá loại phụ cấp “${t.name}”?`, danger: true, ok: 'Xoá', body: <p>Nếu đang có nhân viên hưởng, loại này chỉ bị ẩn (lưu trữ).</p> }))) return;
    try { await api('/allowance-types/' + t.id, { method: 'DELETE' }); reload(); } catch (e: any) { toast(e.message, 'bad'); }
  }
  async function addHol() { try { await api('/holidays', { body: { ...nh, paid: true } }); setNh({ date: '', name: '' }); reload(); } catch (e: any) { toast(e.message, 'bad'); } }
  async function delHol(id: string) { try { await api('/holidays/' + id, { method: 'DELETE' }); reload(); } catch (e: any) { toast(e.message, 'bad'); } }
  async function setRegion(id: string, region: number) { try { await api('/branches/' + id, { method: 'PATCH', body: { region } }); toast('Đã đổi vùng', 'ok'); reload(); a.refreshRefs(); } catch (e: any) { toast(e.message, 'bad'); } }

  const capSi = s.capMultiplier * s.refSalary;
  return <>
    <div className="tabs">
      <button className={tab === 'rates' ? 'on' : ''} onClick={() => setTab('rates')}>Thuế, bảo hiểm, tăng ca</button>
      <button className={tab === 'allow' ? 'on' : ''} onClick={() => setTab('allow')}>Loại phụ cấp ({d.allowanceTypes.filter((t) => !t.archived).length})</button>
      <button className={tab === 'hol' ? 'on' : ''} onClick={() => setTab('hol')}>Ngày lễ ({d.holidays.length})</button>
      <button className={tab === 'branch' ? 'on' : ''} onClick={() => setTab('branch')}>Vùng lương tối thiểu</button>
    </div>
    {tab === 'rates' && <div className="stack">
      <div className="iso">Các mức theo luật được lưu kèm <b>ngày hiệu lực</b>: bảng lương tháng nào dùng bản cài đặt có hiệu lực vào ngày cuối tháng đó. Khi luật đổi, tạo bản mới với ngày hiệu lực mới — bảng lương cũ không bị ảnh hưởng. Nguồn từng con số: xem tài liệu <code>docs/luong.md</code>.</div>
      <div className="card pad row wrap">
        <div className="field"><label>Hiệu lực từ ngày</label><input id="set-eff" className="input" type="date" value={eff} onChange={(e) => setEff(e.target.value)} /></div>
        <div className="small muted" style={{ alignSelf: 'flex-end' }}>Đang xem bản hiệu lực từ {d.currentFrom ? fmtDate(d.currentFrom) : '— (mặc định)'}. Các bản: {d.history.map((h) => fmtDate(h.effectiveFrom)).join(', ') || 'chưa có'}</div>
        <div className="grow" /><button id="set-save" className="btn primary" style={{ alignSelf: 'flex-end' }} disabled={busy} onClick={save}>Lưu cài đặt</button>
      </div>
      <div className="grid-2">
        <div className="card pad stack"><h3 style={{ margin: 0 }}>Thuế TNCN (cư trú, luỹ tiến theo tháng)</h3>
          <div className="grid2"><div className="field"><label>Giảm trừ bản thân / tháng</label><MoneyInput value={s.selfDeduction} onChange={(v) => set({ selfDeduction: v ?? 0 })} /></div>
            <div className="field"><label>Giảm trừ mỗi người phụ thuộc</label><MoneyInput value={s.dependentDeduction} onChange={(v) => set({ dependentDeduction: v ?? 0 })} /></div></div>
          <table className="table"><thead><tr><th>Bậc</th><th>Thu nhập tính thuế đến</th><th>Thuế suất</th></tr></thead><tbody>{s.pitBrackets.map((b, i) => <tr key={i}><td>{i + 1}</td>
            <td>{b.upTo == null ? <span className="muted">Trên {vnd(s.pitBrackets[i - 1]?.upTo ?? 0)}</span> : <MoneyInput value={b.upTo} onChange={(v) => set({ pitBrackets: s.pitBrackets.map((x, j) => (j === i ? { ...x, upTo: v ?? 0 } : x)) })} />}</td>
            <td style={{ width: 120 }}><Pct value={b.rate} onChange={(v) => set({ pitBrackets: s.pitBrackets.map((x, j) => (j === i ? { ...x, rate: v } : x)) })} /></td></tr>)}</tbody></table>
        </div>
        <div className="card pad stack"><h3 style={{ margin: 0 }}>Bảo hiểm bắt buộc</h3>
          <table className="table"><thead><tr><th /><th>BHXH</th><th>BHYT</th><th>BHTN</th><th>Cộng</th></tr></thead><tbody>
            {(['empRates', 'coRates'] as const).map((k) => <tr key={k}><td><b>{k === 'empRates' ? 'Người lao động' : 'Công ty'}</b></td>{(['bhxh', 'bhyt', 'bhtn'] as const).map((x) => <td key={x} style={{ width: 110 }}><Pct value={s[k][x]} onChange={(v) => set({ [k]: { ...s[k], [x]: v } } as any)} /></td>)}
              <td><b>{pct(s[k].bhxh + s[k].bhyt + s[k].bhtn)}</b></td></tr>)}</tbody></table>
          <div className="grid2"><div className="field"><label>Mức tham chiếu / lương cơ sở</label><MoneyInput value={s.refSalary} onChange={(v) => set({ refSalary: v ?? 0 })} /></div>
            <div className="field"><label>Trần = số lần mức tham chiếu</label><input className="input" type="number" value={s.capMultiplier} onChange={(e) => set({ capMultiplier: Number(e.target.value) || 20 })} /></div></div>
          <div className="small muted">Trần đóng BHXH/BHYT: <b>{vnd(capSi)} đ</b>. Trần BHTN = {s.capMultiplier} × lương tối thiểu vùng. Sàn = lương tối thiểu vùng.</div>
          <table className="table"><thead><tr><th>Vùng</th><th>Lương tối thiểu</th><th>Trần BHTN</th></tr></thead><tbody>{(['1', '2', '3', '4'] as const).map((r) => <tr key={r}><td>Vùng {['I', 'II', 'III', 'IV'][+r - 1]}</td>
            <td><MoneyInput value={s.regionMin[r]} onChange={(v) => set({ regionMin: { ...s.regionMin, [r]: v ?? 0 } })} /></td><td>{vnd(s.regionMin[r] * s.capMultiplier)}</td></tr>)}</tbody></table>
        </div>
      </div>
      <div className="grid-2">
        <div className="card pad stack"><h3 style={{ margin: 0 }}>Tăng ca</h3>
          <div className="grid2">
            <div className="field"><label>Bỏ qua nếu dưới (phút)</label><input id="ot-threshold" className="input" type="number" value={s.ot.thresholdMin} onChange={(e) => set({ ot: { ...s.ot, thresholdMin: Math.max(0, Number(e.target.value) || 0) } })} /></div>
            <div className="field"><label>Ngày thường</label><Pct value={s.ot.weekday} onChange={(v) => set({ ot: { ...s.ot, weekday: v } })} /></div>
            <div className="field"><label>Ngày nghỉ hằng tuần</label><Pct value={s.ot.weekend} onChange={(v) => set({ ot: { ...s.ot, weekend: v } })} /></div>
            <div className="field"><label>Ngày lễ, Tết</label><Pct value={s.ot.holiday} onChange={(v) => set({ ot: { ...s.ot, holiday: v } })} /></div>
            <div className="field"><label>Số giờ / công (quy đổi lương giờ)</label><input className="input" type="number" value={s.hoursPerDay} onChange={(e) => set({ hoursPerDay: Number(e.target.value) || 8 })} /></div>
            <div className="field"><label>Miễn thuế tiền tăng ca</label><select className="input" value={s.ot.taxExempt} onChange={(e) => set({ ot: { ...s.ot, taxExempt: e.target.value as any } })}><option value="premium">Chỉ phần trả cao hơn giờ thường (TT 111/2013)</option><option value="full">Toàn bộ (Luật TNCN 109/2025)</option></select></div>
          </div>
          <label className="row small"><input type="checkbox" checked={s.ot.countBeforeShift} onChange={(e) => set({ ot: { ...s.ot, countBeforeShift: e.target.checked } })} /> Tính cả thời gian đến sớm trước giờ vào ca</label>
          <div><div className="small muted" style={{ marginBottom: 4 }}>Ngày nghỉ hằng tuần (tính hệ số ngày nghỉ):</div><div className="row wrap">{[1, 2, 3, 4, 5, 6, 0].map((w) => <label key={w} className="row small"><input type="checkbox" checked={s.weekendDays.includes(w)} onChange={(e) => set({ weekendDays: e.target.checked ? [...s.weekendDays, w] : s.weekendDays.filter((x) => x !== w) })} />{WD_FULL[w]}</label>)}</div></div>
        </div>
        <div className="card pad stack"><h3 style={{ margin: 0 }}>Phạt đi trễ (tuỳ chọn)</h3>
          <div className="grid2"><div className="field"><label>Cách tính</label><select className="input" value={s.latePenalty.mode} onChange={(e) => set({ latePenalty: { ...s.latePenalty, mode: e.target.value as any } })}><option value="none">Không phạt</option><option value="per_minute">Theo phút trễ</option><option value="per_time">Theo số lần trễ</option></select></div>
            <div className="field"><label>Số tiền (đ / {s.latePenalty.mode === 'per_time' ? 'lần' : 'phút'})</label><MoneyInput value={s.latePenalty.amount} disabled={s.latePenalty.mode === 'none'} onChange={(v) => set({ latePenalty: { ...s.latePenalty, amount: v ?? 0 } })} /></div></div>
          <div className="small muted">Số phút/lần trễ lấy từ bảng công. Ngày chấm công trễ vẫn tính đủ công; phạt trừ vào thực nhận (không giảm thu nhập chịu thuế).</div>
        </div>
        <div className="card pad stack"><h3 style={{ margin: 0 }}>Phiếu lương trên app</h3>
          <label className="row small"><input id="set-staff-payslips" type="checkbox" checked={s.staffPayslips !== false} onChange={(e) => set({ staffPayslips: e.target.checked })} /> Cho nhân viên xem phiếu lương trên app</label>
          <div className="small muted">Nhân viên chỉ xem được phiếu của chính mình, và chỉ các tháng đã <b>chốt</b> hoặc <b>đã trả</b> (bảng nháp không bao giờ hiện). Áp dụng theo cài đặt đang hiệu lực tháng hiện tại.</div>
        </div>
      </div>
    </div>}
    {tab === 'allow' && <div className="card pad">
      <div className="row between"><span className="muted small">Cờ “Miễn thuế” + “Trần miễn thuế”: phần vượt trần tính vào thu nhập chịu thuế. “Tính BH”: cộng vào lương đóng bảo hiểm. “Theo công”: chia tỷ lệ công thực tế / công chuẩn.</span><button className="btn primary sm" onClick={() => setNt({ name: '', taxable: true, insurance: false, prorate: false })}>+ Thêm loại</button></div>
      <table className="table" style={{ marginTop: 10 }}><thead><tr><th>Tên</th><th>Chịu thuế</th><th className="right">Trần miễn thuế / tháng</th><th>Tính BH</th><th>Theo công</th><th>Mất nếu trễ quá (lần)</th><th /></tr></thead>
        <tbody>{[...d.allowanceTypes.filter((t) => !t.archived), ...(nt && !nt.id ? [nt as AllowanceType] : [])].map((t) => { const ed = nt && (nt.id === t.id || (!t.id && !nt.id)); const x = (ed ? nt : t) as AllowanceType; const up = (p: Partial<AllowanceType>) => setNt({ ...x, ...p });
          return <tr key={t.id || 'new'}>
            <td>{ed ? <input className="input" value={x.name} onChange={(e) => up({ name: e.target.value })} /> : <b>{t.name}</b>}</td>
            <td>{ed ? <select className="input" value={x.taxable ? '1' : '0'} onChange={(e) => up({ taxable: e.target.value === '1' })}><option value="1">Có</option><option value="0">Không (miễn)</option></select> : t.taxable ? 'Có' : <span className="badge ok">Miễn thuế</span>}</td>
            <td className="right">{ed ? <MoneyInput value={x.taxFreeCap} disabled={x.taxable} onChange={(v) => up({ taxFreeCap: v })} placeholder="Không giới hạn" /> : t.taxable ? '—' : t.taxFreeCap != null ? vnd(t.taxFreeCap) : 'Không giới hạn'}</td>
            <td>{ed ? <input type="checkbox" checked={x.insurance} onChange={(e) => up({ insurance: e.target.checked })} /> : t.insurance ? '✓' : ''}</td>
            <td>{ed ? <input type="checkbox" checked={x.prorate} onChange={(e) => up({ prorate: e.target.checked })} /> : t.prorate ? '✓' : ''}</td>
            <td>{ed ? <input className="input" type="number" style={{ width: 90 }} value={x.lostIfLateOver ?? ''} onChange={(e) => up({ lostIfLateOver: e.target.value === '' ? null : Number(e.target.value) })} /> : t.lostIfLateOver ?? ''}</td>
            <td className="right nowrap">{ed ? <><button className="btn sm" onClick={() => setNt(null)}>Huỷ</button><button className="btn sm primary" disabled={!x.name?.trim()} onClick={() => saveType(x)}>Lưu</button></>
              : <><button className="btn sm ghost" onClick={() => setNt(t)}>Sửa</button><button className="btn sm ghost" onClick={() => delType(t)}>Xoá</button></>}</td></tr>; })}</tbody></table>
    </div>}
    {tab === 'hol' && <div className="card pad">
      <div className="small muted">Ngày lễ có ca được tính đủ công (hưởng lương). Đi làm ngày lễ: cả thời gian làm là tăng ca hệ số ngày lễ (sau khi duyệt).</div>
      <div className="row wrap" style={{ margin: '10px 0' }}><input className="input" type="date" style={{ maxWidth: 170 }} value={nh.date} onChange={(e) => setNh({ ...nh, date: e.target.value })} /><input className="input" style={{ maxWidth: 300 }} placeholder="Tên ngày lễ" value={nh.name} onChange={(e) => setNh({ ...nh, name: e.target.value })} /><button className="btn primary sm" disabled={!nh.date || !nh.name.trim()} onClick={addHol}>+ Thêm</button></div>
      <table className="table"><thead><tr><th>Ngày</th><th>Thứ</th><th>Tên</th><th /></tr></thead><tbody>{d.holidays.map((h) => <tr key={h.id}><td>{fmtDate(h.date)}</td><td>{WD_FULL[new Date(h.date + 'T00:00:00Z').getUTCDay()]}</td><td>{h.name}</td><td className="right"><button className="btn sm ghost" onClick={() => delHol(h.id)}>Xoá</button></td></tr>)}</tbody></table>
    </div>}
    {tab === 'branch' && <div className="card pad">
      <div className="small muted">Vùng quyết định lương tối thiểu (sàn đóng BH) và trần BHTN của nhân viên làm tại chi nhánh. Nội thành Hà Nội, TP.HCM là vùng I (Nghị định 293/2025/NĐ-CP).</div>
      <table className="table" style={{ marginTop: 10 }}><thead><tr><th>Chi nhánh</th><th>Địa chỉ</th><th>Vùng</th><th className="right">Lương tối thiểu</th></tr></thead><tbody>{d.branches.map((b) => <tr key={b.id}><td><b>{b.name}</b></td><td className="small muted">{b.address}</td>
        <td><select className="input" style={{ width: 110 }} value={b.region} onChange={(e) => setRegion(b.id, Number(e.target.value))}>{[1, 2, 3, 4].map((r) => <option key={r} value={r}>Vùng {['I', 'II', 'III', 'IV'][r - 1]}</option>)}</select></td><td className="right">{vnd(s.regionMin[String(b.region) as '1'])}</td></tr>)}</tbody></table>
    </div>}
  </>;
}

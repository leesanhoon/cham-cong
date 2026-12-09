'use client';
import { useState } from 'react';
import { api, download } from '@/lib/api';
import { useToast } from '@/lib/ui';
import { todayVN, vnd } from '@/lib/payroll';

interface Row { row: number; code: string; name: string; payType: 'thang' | 'gio'; baseSalary: number; hourlyRate: number; insuranceSalary: number | null; hasProfile: boolean; allowances: { name: string; amount: number }[]; errors: string[] }
interface Preview { summary: { total: number; valid: number; invalid: number; effectiveFrom: string }; rows: Row[] }

export default function SalaryImportPage() {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null); const [eff, setEff] = useState(todayVN().slice(0, 8) + '01');
  const [pv, setPv] = useState<Preview | null>(null); const [busy, setBusy] = useState(false); const [done, setDone] = useState(false);
  async function send(dry: boolean) {
    if (!file) return; setBusy(true);
    try { const fd = new FormData(); fd.append('file', file);
      const r = await api<Preview>(`/salary/import?dryRun=${dry ? 1 : 0}&effectiveFrom=${eff}`, { form: fd });
      if (dry) setPv(r); else { toast(`Đã nhập lương cho ${r.summary.valid} nhân viên`, 'ok'); setDone(true); }
    } catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }
  const step = done ? 3 : pv ? 2 : 1;
  return <>
    <div className="steps"><div className={step === 1 ? 'on' : 'done'}>1. Chọn file</div><div className={step === 2 ? 'on' : step > 2 ? 'done' : ''}>2. Kiểm tra</div><div className={step === 3 ? 'on' : ''}>3. Hoàn tất</div></div>
    {step === 1 && <div className="card pad stack">
      <div className="iso">Tải file mẫu (đã có sẵn mã + tên nhân viên đang làm), điền <b>Lương cơ bản</b>, <b>Lương đóng BH</b> (trống = theo lương), <b>Loại</b> (tháng/giờ), <b>Lương giờ</b> và số tiền từng phụ cấp. Mỗi dòng tạo một mức lương mới có hiệu lực từ ngày bên dưới (lịch sử cũ được giữ).</div>
      <div className="row wrap"><button className="btn" onClick={() => download('/salary/import/template', 'mau-nhap-luong.xlsx').catch((e) => toast(e.message, 'bad'))}>⬇ Tải file mẫu</button>
        <div className="field"><label>Hiệu lực từ ngày</label><input className="input" type="date" value={eff} onChange={(e) => setEff(e.target.value)} /></div></div>
      <label className="drop"><input type="file" accept=".xlsx" style={{ display: 'none' }} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />{file ? <b>{file.name}</b> : 'Bấm để chọn file .xlsx'}</label>
      <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" disabled={!file || busy} onClick={() => send(true)}>{busy ? 'Đang đọc…' : 'Kiểm tra →'}</button></div>
    </div>}
    {step === 2 && pv && <div className="card pad stack">
      <div className="row wrap"><span className="badge ok">{pv.summary.valid} dòng hợp lệ</span>{pv.summary.invalid > 0 && <span className="badge bad">{pv.summary.invalid} dòng lỗi (sẽ bỏ qua)</span>}<span className="muted small">Hiệu lực từ {pv.summary.effectiveFrom}</span></div>
      <div className="tbl-wrap" style={{ maxHeight: '60vh' }}><table className="table"><thead><tr><th>Dòng</th><th>Mã NV</th><th>Họ tên</th><th>Loại</th><th className="right">Lương</th><th className="right">Lương đóng BH</th><th>Phụ cấp</th><th>Lỗi</th></tr></thead>
        <tbody>{pv.rows.map((r) => <tr key={r.row} className={r.errors.length ? 'err-row' : ''}><td>{r.row}</td><td>{r.code}</td><td>{r.name}</td><td>{r.payType === 'gio' ? 'Giờ' : 'Tháng'}</td>
          <td className="right">{r.hasProfile ? vnd(r.payType === 'gio' ? r.hourlyRate : r.baseSalary) : <span className="muted">không đổi</span>}</td><td className="right">{r.insuranceSalary != null ? vnd(r.insuranceSalary) : '—'}</td>
          <td className="small">{r.allowances.map((a) => `${a.name}: ${vnd(a.amount)}`).join(' · ')}</td><td className="small" style={{ color: 'var(--bad)' }}>{r.errors.join('; ')}</td></tr>)}</tbody></table></div>
      <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={() => setPv(null)}>← Chọn lại</button><button className="btn primary" disabled={busy || !pv.summary.valid} onClick={() => send(false)}>Nhập {pv.summary.valid} dòng</button></div>
    </div>}
    {step === 3 && <div className="card pad center stack"><h3>Đã nhập xong</h3><p className="muted">Xem lại trong hồ sơ nhân viên → tab Lương, hoặc tính lại bảng lương nháp.</p>
      <div className="row" style={{ justifyContent: 'center' }}><button className="btn" onClick={() => { setPv(null); setFile(null); setDone(false); }}>Nhập file khác</button><a className="btn primary" href="/payroll/">Đến bảng lương</a></div></div>}
  </>;
}

'use client';
/* Bản in phiếu lương: /payroll/print/?run=<id>[&emp=<employeeId>] — mở ở tab mới, tự gọi window.print().
   Mỗi nhân viên 1 trang A5 (nửa A4). Thêm &noprint=1 để chỉ xem, không bật hộp thoại in. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { moneyToWordsVi, payslipSections, type PayLine } from '@cc/shared';
import { api } from '@/lib/api';
import { useAdmin } from '@/lib/admin';
import { ErrorBox, Spinner } from '@/lib/ui';
import { num2, vnd } from '@/lib/payroll';

interface Item {
  id: string; employeeId: string; congChuan: number; congThucTe: number; gross: number; bhNld: number; thueTncn: number; thucNhan: number;
  employee: { code: string; name: string; title: string; department: string; branch: string; bankName?: string | null; bankAccount: string | null };
  payType: 'thang' | 'gio'; attendance: { lateCount: number; lateMinutes: number; earlyMinutes: number; workedHours: number } | null; lines: PayLine[];
}
interface Run { id: string; month: string; status: 'nhap' | 'chot' | 'da_tra'; lockedAt: string | null; items: Item[] }

const mask = (s: string | null | undefined) => { const d = (s || '').replace(/\s/g, ''); return d ? '•••• ' + d.slice(-4) : '—'; };
const money = (n: number) => vnd(n) + ' đ';

export default function PayslipPrintPage() {
  const a = useAdmin();
  const [q, setQ] = useState<{ run: string; emp: string | null; noprint: boolean } | null>(null);
  const [data, setData] = useState<Run | null>(null); const [err, setErr] = useState<string | null>(null);
  useEffect(() => { const p = new URLSearchParams(location.search); setQ({ run: p.get('run') || '', emp: p.get('emp'), noprint: p.get('noprint') === '1' }); }, []);
  useEffect(() => { if (q?.run) api<Run>('/payroll/runs/' + q.run).then(setData, (e) => setErr(e.message)); else if (q) setErr('Thiếu mã bảng lương (?run=)'); }, [q]);
  const items = useMemo(() => (data?.items || []).filter((i) => !q?.emp || i.employeeId === q.emp), [data, q]);
  useEffect(() => {
    if (!data || !items.length) return;
    const [y, m] = data.month.split('-');
    document.title = items.length === 1 ? `Phiếu lương ${m}-${y} ${items[0].employee.code} ${items[0].employee.name}` : `Phiếu lương ${m}-${y} (${items.length} người)`;
    if (!q?.noprint) { const t = setTimeout(() => window.print(), 400); return () => clearTimeout(t); }
  }, [data, items, q]);

  if (!a.isAdmin) return <div className="card pad center" style={{ margin: 40 }}><h3>Chỉ admin công ty mới in được phiếu lương</h3></div>;
  if (err) return <div style={{ padding: 30 }}><ErrorBox error={err} retry={() => location.reload()} /></div>;
  if (!data) return <Spinner />;
  const [y, m] = data.month.split('-');
  return <div className="slip-root">
    <style>{CSS}</style>
    <div className="slip-bar no-print">
      <b>Phiếu lương tháng {m}/{y}</b><span className="muted">· {items.length} phiếu · mỗi phiếu 1 trang A5</span>
      {data.status === 'nhap' && <span className="badge warn">Bảng lương nháp — chưa chốt</span>}
      <div className="grow" />
      <button id="slip-print" className="btn primary" onClick={() => window.print()}>🖨 In / Lưu PDF</button>
      <button className="btn" onClick={() => window.close()}>Đóng</button>
    </div>
    {!items.length && <div className="card pad center" style={{ margin: 30 }}>Không có nhân viên này trong bảng lương.</div>}
    {items.map((it) => <Slip key={it.id} it={it} run={data} company={a.tenant.name} />)}
  </div>;
}

function Slip({ it, run, company }: { it: Item; run: Run; company: string }) {
  const [y, m] = run.month.split('-'); const e = it.employee;
  const secs = payslipSections(it.lines).filter((s) => s.key !== 'thuc_nhan');
  const net = it.thucNhan;
  // Tự thu nhỏ nội dung nếu dài hơn 1 trang A5 (nhiều phụ cấp / điều chỉnh) — luôn đúng 1 trang / người
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return; el.style.transform = ''; el.style.width = '';
    const par = el.parentElement!; const cs = getComputedStyle(par);
    const avail = par.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - 2; const h = el.scrollHeight;
    if (h > avail) { const k = Math.max(0.6, avail / h); el.style.transform = `scale(${k})`; el.style.transformOrigin = 'top left'; el.style.width = `${100 / k}%`; }
  }, [it]);
  return <section className="slip" data-emp={e.code}><div ref={box} className="slip-in">
    {run.status === 'nhap' && <div className="slip-draft">BẢN NHÁP</div>}
    <div className="slip-head"><div className="slip-co">{company}</div><div className="slip-sub">Mã NV {e.code}</div></div>
    <h1>PHIẾU LƯƠNG THÁNG {m}/{y}</h1>
    <table className="slip-info"><tbody>
      <tr><td>Họ và tên</td><td><b>{e.name}</b></td><td>Mã NV</td><td>{e.code}</td></tr>
      <tr><td>Chức danh</td><td>{e.title || '—'}</td><td>Phòng ban</td><td>{e.department || '—'}</td></tr>
      <tr><td>Chi nhánh</td><td>{e.branch || '—'}</td><td>Tài khoản</td><td>{e.bankName ? e.bankName + ' ' : ''}{mask(e.bankAccount)}</td></tr>
    </tbody></table>
    {it.attendance && <div className="slip-att">Hình thức: {it.payType === 'gio' ? 'lương giờ' : 'lương tháng'} · Đi trễ {it.attendance.lateCount} lần / {it.attendance.lateMinutes} phút · Về sớm {it.attendance.earlyMinutes} phút{it.payType === 'gio' ? ` · ${num2(it.attendance.workedHours)} giờ làm` : ''}</div>}
    <table className="slip-lines"><tbody>
      {secs.map((s) => [
        <tr key={s.key} className="sec"><td colSpan={2}>{s.title}</td></tr>,
        ...(s.lines.length ? s.lines.map((l, i) => <tr key={s.key + i}><td>{l.label}{l.detail && <span className="d"> · {l.detail}</span>}</td><td className="v">{s.unit === 'cong' ? num2(l.amount) + ' công' : money(l.amount)}</td></tr>)
          : [<tr key={s.key + '-none'}><td className="muted" colSpan={2}>Không có</td></tr>]),
        s.total && s.lines.length > 0 ? <tr key={s.key + '-t'} className="sub"><td>{s.total.label}</td><td className="v">{money(s.total.amount)}</td></tr> : null,
      ])}
      <tr className="net"><td>THỰC NHẬN</td><td className="v">{money(net)}</td></tr>
    </tbody></table>
    <div className="slip-words">Bằng chữ: <i>{moneyToWordsVi(net)}</i></div>
    <div className="slip-sign">
      <div><b>Người lập phiếu</b><span>(Ký, ghi rõ họ tên)</span></div>
      <div><b>Người nhận</b><span>(Ký, ghi rõ họ tên)</span><em>{e.name}</em></div>
    </div>
  </div></section>;
}

const CSS = `
body{background:#e9edf2}
.slip-root{padding:0 0 30px}
.slip-bar{position:sticky;top:0;z-index:5;display:flex;gap:10px;align-items:center;padding:10px 18px;background:#fff;border-bottom:1px solid #dde3ea;margin-bottom:18px}
.slip-bar .grow{flex:1}
.slip{position:relative;width:148mm;height:210mm;box-sizing:border-box;margin:0 auto 18px;padding:8mm 9mm;background:#fff;color:#111;font-size:9pt;line-height:1.3;box-shadow:0 4px 18px rgba(0,0,0,.12);overflow:hidden}
.slip-head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:1.5px solid #0f766e;padding-bottom:2mm}
.slip-co{font-weight:700;font-size:10pt;text-transform:uppercase;max-width:100mm}
.slip-sub{font-size:8pt;color:#555}
.slip h1{font-size:13pt;text-align:center;margin:3mm 0 2.5mm;letter-spacing:.02em}
.slip-info{width:100%;border-collapse:collapse;font-size:8.5pt;margin-bottom:1.5mm}
.slip-info td{padding:.6mm 1mm;vertical-align:top}
.slip-info td:nth-child(odd){color:#555;white-space:nowrap;width:17mm}
.slip-att{font-size:7.5pt;color:#555;margin:0 1mm 1.5mm}
.slip-lines{width:100%;border-collapse:collapse}
.slip-lines td{padding:.45mm 1mm;border-bottom:.5px dotted #bbb;vertical-align:top;font-size:8.3pt}
.slip-lines td.v{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;width:30mm}
.slip-lines .d{font-size:6.6pt;color:#777;line-height:1.15}
.slip-lines tr.sec td{background:#eef6f5;font-weight:700;font-size:8pt;text-transform:uppercase;letter-spacing:.03em;color:#0f5f58;border-bottom:0;padding-top:1mm}
.slip-lines tr.sub td{font-weight:700;border-bottom:.8px solid #888}
.slip-lines tr.net td{font-weight:800;font-size:11pt;background:#0f766e;color:#fff;padding:1.6mm 1.5mm;border:0}
.slip-lines td.muted{color:#888;font-style:italic}
.slip-words{margin:2mm 1mm 0;font-size:8.5pt}
.slip-sign{display:flex;justify-content:space-around;text-align:center;margin-top:4mm}
.slip-sign div{display:flex;flex-direction:column;min-height:20mm;width:45%}
.slip-sign span{font-size:7.5pt;color:#666;font-style:italic}
.slip-sign em{margin-top:auto;font-style:normal;font-weight:600}
.slip-draft{position:absolute;top:70mm;left:0;right:0;text-align:center;font-size:44pt;font-weight:800;color:rgba(220,38,38,.12);transform:rotate(-25deg);pointer-events:none}
@page{size:A5 portrait;margin:0}
@media print{
  body{background:#fff}
  .no-print{display:none!important}
  .slip-root{padding:0}
  .slip{margin:0;box-shadow:none;break-after:page;page-break-after:always}
  .slip:last-child{break-after:auto;page-break-after:auto}
  .slip-lines tr.sec td,.slip-lines tr.net td{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}
`;

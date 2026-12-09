'use client';
import { DragEvent, useRef, useState } from 'react';
import Link from 'next/link';
import { api, download } from '@/lib/api';
import { useAdmin } from '@/lib/admin';
import type { ImportRow, ImportSummary } from '@/lib/types';
import { useToast } from '@/lib/ui';

const COLS = ['Mã NV', 'Họ tên', 'Giới tính', 'Ngày sinh', 'SĐT', 'Email', 'Phòng ban', 'Chức vụ', 'Chi nhánh', 'Ngày vào làm', 'Ca mặc định'];
const REQ = ['Mã NV', 'Họ tên', 'SĐT', 'Phòng ban'];

type State = { file: File; summary: ImportSummary; rows: ImportRow[]; saved?: ImportSummary } | null;

export default function ImportPage() {
  const a = useAdmin(); const toast = useToast();
  const [st, setSt] = useState<State>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [onlyErr, setOnlyErr] = useState(false);
  const inp = useRef<HTMLInputElement>(null);
  const step = !st ? 1 : st.saved ? 3 : 2;

  async function send(file: File, dryRun: boolean) {
    const fd = new FormData(); fd.append('file', file);
    return api<{ summary: ImportSummary; rows?: ImportRow[]; saved?: boolean }>(`/employees/import?dryRun=${dryRun ? 1 : 0}`, { form: fd, method: 'POST' });
  }
  async function handle(file?: File | null) {
    if (!file) return; setErr(null);
    if (!/\.xlsx$/i.test(file.name)) { setErr('Cần file Excel .xlsx'); return; }
    if (file.size > 5 * 1024 * 1024) { setErr('File quá 5 MB'); return; }
    setBusy(true);
    try { const r = await send(file, true); setSt({ file, summary: r.summary, rows: r.rows || [] }); setOnlyErr(false); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); if (inp.current) inp.current.value = ''; }
  }
  async function commit() {
    if (!st) return; setBusy(true);
    try { const r = await send(st.file, false); setSt({ ...st, saved: r.summary }); toast('Đã lưu dữ liệu nhân viên', 'ok'); a.refreshRefs(); }
    catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }
  async function tpl() { try { await download('/employees/import/template', 'mau-nhap-nhan-vien.xlsx'); } catch (e: any) { toast(e.message, 'bad'); } }
  function errCsv() {
    if (!st) return;
    const bad = st.rows.filter((r) => r.errors.length);
    const esc = (v: unknown) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const lines = [[...COLS, 'Dòng', 'Lỗi'].map(esc).join(','), ...bad.map((r) => [...COLS.map((c) => r.raw[c]), r.row, r.errors.join('; ')].map(esc).join(','))];
    const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob); const el = document.createElement('a'); el.href = url; el.download = 'dong-loi.csv'; el.click(); setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); handle(e.dataTransfer.files?.[0]); };

  return <>
    <div className="steps"><div className={step === 1 ? 'on' : 'done'}>1. Tải file mẫu & chọn file</div><div className={step === 2 ? 'on' : step > 2 ? 'done' : ''}>2. Xem trước, kiểm lỗi</div><div className={step === 3 ? 'on' : ''}>3. Lưu</div></div>
    {step === 1 && <div className="grid-2">
      <div className="card pad"><h3>Chọn file Excel nhân viên</h3>
        <div className="drop" style={drag ? { borderColor: 'var(--brand)' } : undefined} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}>
          <div style={{ fontSize: 34 }}>📄</div><p><b>Kéo file .xlsx vào đây</b> hoặc</p>
          <label className="btn primary">{busy ? 'Đang kiểm tra…' : 'Chọn file'}<input ref={inp} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden disabled={busy} onChange={(e) => handle(e.target.files?.[0])} /></label>
          <p className="small muted" style={{ marginTop: 12 }}>Hệ thống chỉ <b>kiểm tra</b> ở bước này, chưa lưu gì.</p></div>
        {err && <div className="err-box" style={{ marginTop: 12 }}>{err}</div>}</div>
      <div className="card pad"><h3>File mẫu</h3><p className="muted">Các cột cần có (đúng tên tiêu đề):</p>
        <div className="row wrap">{COLS.map((c) => <span key={c} className={'badge ' + (REQ.includes(c) ? 'brand' : '')}>{c}</span>)}</div>
        <p className="small muted">Cột xanh là bắt buộc. Phòng ban, chi nhánh phải trùng tên đã tạo (xem sheet “Danh mục” trong file mẫu). Ngày dạng 25/12/1995. Mã NV đã có → cập nhật hồ sơ. Chi nhánh để trống → chi nhánh đầu tiên.</p>
        <button className="btn" onClick={tpl}>⬇ Tải file mẫu</button></div>
    </div>}
    {step === 2 && st && <div className="card pad">
      <div className="row wrap between"><div><h3 style={{ margin: 0 }}>{st.file.name}</h3>
        <span className="muted">{st.summary.total} dòng · <b style={{ color: 'var(--ok)' }}>{st.summary.valid} hợp lệ</b> ({st.summary.update} cập nhật, {st.summary.create} thêm mới) · <b style={{ color: 'var(--bad)' }}>{st.summary.invalid} lỗi</b></span></div>
        <div className="row wrap">
          {st.summary.invalid > 0 && <label className="row small"><input type="checkbox" checked={onlyErr} onChange={(e) => setOnlyErr(e.target.checked)} /> Chỉ dòng lỗi</label>}
          <button className="btn" onClick={() => setSt(null)}>← Chọn file khác</button>
          {st.summary.invalid > 0 && <button className="btn" onClick={errCsv}>⬇ Tải danh sách lỗi</button>}
          <button className="btn primary" onClick={commit} disabled={!st.summary.valid || busy}>{busy ? 'Đang lưu…' : `Lưu ${st.summary.valid} dòng hợp lệ`}</button></div></div>
      <div className="tbl-wrap" style={{ marginTop: 12, maxHeight: 560 }}><table className="table"><thead><tr><th>Dòng</th><th>Mã NV</th><th>Họ tên</th><th>SĐT</th><th>Phòng ban</th><th>Chi nhánh</th><th>Kết quả kiểm tra</th></tr></thead>
        <tbody>{st.rows.filter((r) => !onlyErr || r.errors.length).map((r) => <tr key={r.row} className={r.errors.length ? 'err-row' : ''}>
          <td>{r.row}</td><td>{r.code}</td><td>{r.name}</td><td>{r.phone}</td><td>{String(r.raw['Phòng ban'] ?? '')}</td><td>{String(r.raw['Chi nhánh'] ?? '')}</td>
          <td>{r.errors.length ? r.errors.map((x) => <span key={x} className="badge bad" style={{ margin: 2 }}>{x}</span>) : r.action === 'update' ? <span className="badge info">Cập nhật hồ sơ có sẵn</span> : <span className="badge ok">Thêm mới</span>}</td></tr>)}
          {!st.rows.length && <tr><td colSpan={7} className="empty">File không có dòng dữ liệu nào.</td></tr>}</tbody></table></div>
    </div>}
    {step === 3 && st?.saved && <div className="card pad center"><div style={{ fontSize: 40 }}>✅</div><h2>Đã lưu xong</h2>
      <p>Thêm mới <b>{st.saved.create}</b> · cập nhật <b>{st.saved.update}</b> · bỏ qua <b>{st.saved.invalid}</b> dòng lỗi.</p>
      <p className="small muted">Nhân viên mới cần mã kích hoạt app — mở hồ sơ từng người để xem mã.</p>
      <div className="row" style={{ justifyContent: 'center' }}><Link className="btn primary" href="/employees/">Xem danh sách nhân viên</Link><button className="btn" onClick={() => setSt(null)}>Nhập file khác</button></div></div>}
  </>;
}

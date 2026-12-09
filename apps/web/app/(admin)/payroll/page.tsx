'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ADJ_TYPE_LABEL } from '@cc/shared';
import { api, download } from '@/lib/api';
import { Dialog, Drawer, ErrorBox, fmtDateTime, Spinner, useConfirm, useLoad, useToast } from '@/lib/ui';
import { MoneyInput, monthLabel, num2, RUN_STATUS, todayVN, vnd } from '@/lib/payroll';

interface Run { id: string; month: string; status: 'nhap' | 'chot' | 'da_tra'; createdAt: string; computedAt: string | null; lockedAt: string | null; paidAt: string | null; totals: Record<string, number> }
interface Line { group: string; label: string; detail?: string; amount: number }
interface Adj { id: string; employeeId: string; type: keyof typeof ADJ_TYPE_LABEL; amount: number; taxable: boolean; note: string }
interface Item {
  id: string; employeeId: string; congChuan: number; congThucTe: number; luongTheoCong: number; phuCap: number; tangCa: number; thuong: number; khauTruKhac: number; gross: number;
  bhxh: number; bhyt: number; bhtn: number; bhNld: number; bhCty: number; thuNhapChiuThue: number; giamTruBanThan: number; soNpt: number; giamTruNpt: number; thuNhapTinhThue: number; thueTncn: number; tamUng: number; thucNhan: number;
  employee: { code: string; name: string; title: string; department: string; branch: string; region: number; bankAccount: string | null };
  payType: 'thang' | 'gio'; insurance: { on: boolean; why: string }; attendance: { lateCount: number; lateMinutes: number; earlyMinutes: number; workedHours: number }; lines: Line[]; adjustments: Adj[];
}
type Detail = Run & { items: Item[]; settings: any };

const COLS: [keyof Item, string][] = [['congChuan', 'Công chuẩn'], ['congThucTe', 'Công thực tế'], ['luongTheoCong', 'Lương theo công'], ['phuCap', 'Phụ cấp'], ['tangCa', 'Tăng ca'], ['thuong', 'Thưởng'], ['gross', 'Tổng thu nhập'],
  ['bhNld', 'BH NLĐ'], ['thuNhapTinhThue', 'TN tính thuế'], ['thueTncn', 'Thuế TNCN'], ['khauTruKhac', 'Khấu trừ'], ['tamUng', 'Tạm ứng'], ['thucNhan', 'Thực nhận'], ['bhCty', 'BH công ty']];
const EXPORTS: [string, string][] = [['tong-hop', 'Bảng lương tổng hợp'], ['bao-hiem', 'Bảng kê bảo hiểm'], ['thue', 'Bảng kê thuế TNCN'], ['chuyen-khoan', 'File chuyển khoản']];

export default function PayrollPage() {
  const [runId, setRunId] = useState<string | null>(null);
  useEffect(() => { const id = new URLSearchParams(location.search).get('run'); if (id) setRunId(id); }, []);
  const open = (id: string | null) => { setRunId(id); history.replaceState(null, '', location.pathname + (id ? '?run=' + id : '')); };
  return runId ? <RunView id={runId} onBack={() => open(null)} /> : <RunList onOpen={open} />;
}

function RunList({ onOpen }: { onOpen: (id: string) => void }) {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => api<Run[]>('/payroll/runs'), []);
  const now = todayVN().slice(0, 7);
  const [month, setMonth] = useState(now); const [busy, setBusy] = useState(false);
  async function create() {
    setBusy(true);
    try { const r = await api<Run & { skipped: { code: string; name: string; reason: string }[] }>('/payroll/runs', { body: { month } });
      toast(`Đã tính lương ${monthLabel(month).toLowerCase()} cho ${r.totals.employees} nhân viên${r.skipped.length ? ` · ${r.skipped.length} người chưa có hồ sơ lương` : ''}`, 'ok'); onOpen(r.id);
    } catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }
  const exists = data?.find((r) => r.month === month);
  return <>
    <div className="iso" style={{ marginBottom: 14 }}>Mỗi tháng một bảng lương. <b>Nháp</b>: tính lại thoải mái, thêm thưởng/khấu trừ. <b>Chốt</b>: lưu bản chụp mọi số liệu, không sửa được nữa (muốn sửa phải mở khoá, có ghi lý do vào nhật ký). Tính lương dựa trên bảng công, tăng ca <b>đã duyệt</b>, hồ sơ lương và phụ cấp.</div>
    <div className="card pad row wrap" style={{ marginBottom: 14 }}>
      <div className="field"><label>Tháng</label><input id="pr-month" className="input" type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></div>
      <button id="pr-create" className="btn primary" style={{ alignSelf: 'flex-end' }} disabled={busy || !month || (exists && exists.status !== 'nhap')} onClick={create}>{busy ? 'Đang tính…' : exists ? (exists.status === 'nhap' ? '↻ Tính lại bảng nháp' : 'Đã chốt') : '+ Tạo bảng lương'}</button>
      <div className="grow" /><Link className="btn" href="/overtime/">Duyệt tăng ca</Link><Link className="btn" href="/payroll/settings/">Cài đặt lương</Link>
    </div>
    {error && <ErrorBox error={error} retry={reload} />}
    {loading && !data ? <Spinner /> : <div className="card tbl-wrap"><table className="table"><thead><tr><th>Tháng</th><th>Trạng thái</th><th className="right">Số NV</th><th className="right">Tổng thu nhập</th><th className="right">BH NLĐ</th><th className="right">Thuế TNCN</th><th className="right">Thực nhận</th><th className="right">BH công ty</th><th>Cập nhật</th></tr></thead>
      <tbody>{data?.length ? data.map((r) => <tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => onOpen(r.id)}>
        <td><b>{monthLabel(r.month)}</b></td><td><span className={'badge ' + RUN_STATUS[r.status][1]}>{RUN_STATUS[r.status][0]}</span></td>
        <td className="right">{r.totals.employees ?? 0}</td><td className="right">{vnd(r.totals.gross)}</td><td className="right">{vnd(r.totals.bh_nld)}</td><td className="right">{vnd(r.totals.thue_tncn)}</td>
        <td className="right"><b>{vnd(r.totals.thuc_nhan)}</b></td><td className="right">{vnd(r.totals.bh_cty)}</td>
        <td className="small muted">{r.paidAt ? 'Trả ' + fmtDateTime(r.paidAt) : r.lockedAt ? 'Chốt ' + fmtDateTime(r.lockedAt) : r.computedAt ? 'Tính ' + fmtDateTime(r.computedAt) : ''}</td></tr>)
        : <tr><td colSpan={9} className="empty">Chưa có bảng lương nào. Chọn tháng rồi bấm “Tạo bảng lương”.</td></tr>}</tbody></table></div>}
  </>;
}

function RunView({ id, onBack }: { id: string; onBack: () => void }) {
  const toast = useToast(); const confirm = useConfirm();
  const { data, error, loading, reload } = useLoad(() => api<Detail>('/payroll/runs/' + id), [id]);
  const [q, setQ] = useState(''); const [open, setOpen] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const [unlock, setUnlock] = useState<string | null>(null);
  const items = useMemo(() => { const s = q.trim().toLowerCase(); return (data?.items || []).filter((i) => !s || i.employee.name.toLowerCase().includes(s) || i.employee.code.toLowerCase().includes(s) || i.employee.department.toLowerCase().includes(s)); }, [data, q]);
  if (error) return <ErrorBox error={error} retry={reload} />;
  if (loading && !data) return <Spinner />;
  const r = data!; const draft = r.status === 'nhap'; const cur = r.items.find((i) => i.employeeId === open);
  const tot = (k: keyof Item) => items.reduce((t, i) => t + (i[k] as number), 0);

  async function act(path: string, msg: string, body?: unknown) {
    setBusy(true); try { await api(`/payroll/runs/${id}/${path}`, { body: body ?? {} }); toast(msg, 'ok'); reload(); } catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }
  async function lock() {
    if (!(await confirm({ title: `Chốt bảng lương ${monthLabel(r.month).toLowerCase()}?`, ok: 'Chốt bảng lương', body: <p>Hệ thống tính lại lần cuối và lưu bản chụp. Sau khi chốt <b>không sửa được</b> thưởng, khấu trừ, tăng ca của tháng này. Thực nhận: <b>{vnd(r.totals.thuc_nhan)} đ</b> cho {r.totals.employees} nhân viên.</p> }))) return;
    act('lock', 'Đã chốt bảng lương');
  }
  async function paid() { if (await confirm({ title: 'Đánh dấu đã trả lương?', ok: 'Đã trả', body: <p>Xác nhận đã chuyển khoản lương {monthLabel(r.month).toLowerCase()}.</p> })) act('mark-paid', 'Đã đánh dấu trả lương'); }
  async function exp(kind: string, label: string) { try { const n = await download(`/payroll/runs/${id}/export/${kind}`, kind + '.xlsx'); toast('Đã tải ' + n, 'ok'); } catch (e: any) { toast(label + ': ' + e.message, 'bad'); } }

  return <>
    <div className="row wrap" style={{ marginBottom: 12 }}>
      <button className="btn" onClick={onBack}>← Danh sách</button>
      <h2 style={{ margin: 0 }}>Bảng lương {monthLabel(r.month).toLowerCase()}</h2><span id="run-status" className={'badge ' + RUN_STATUS[r.status][1]}>{RUN_STATUS[r.status][0]}</span>
      <div className="grow" />
      {draft && <><button className="btn" disabled={busy} onClick={() => act('recompute', 'Đã tính lại')}>↻ Tính lại</button><button id="pr-lock" className="btn primary" disabled={busy} onClick={lock}>🔒 Chốt bảng lương</button></>}
      {r.status === 'chot' && <button id="pr-paid" className="btn ok" disabled={busy} onClick={paid}>✓ Đánh dấu đã trả</button>}
      {!draft && <button id="pr-unlock" className="btn danger" disabled={busy} onClick={() => setUnlock('')}>Mở khoá</button>}
    </div>
    <div className="kv" style={{ marginBottom: 12 }}>
      <div><span className="small muted">Nhân viên</span><b>{r.totals.employees}</b>{r.totals.skipped ? <span className="small muted">{r.totals.skipped} người chưa có hồ sơ lương</span> : null}</div>
      <div><span className="small muted">Tổng thu nhập</span><b>{vnd(r.totals.gross)}</b></div>
      <div><span className="small muted">Thực nhận (chuyển khoản)</span><b style={{ color: 'var(--brand)' }}>{vnd(r.totals.thuc_nhan)}</b></div>
      <div><span className="small muted">Chi phí công ty (gross + BH công ty)</span><b>{vnd((r.totals.gross || 0) + (r.totals.bh_cty || 0))}</b></div>
    </div>
    <div className="row wrap" style={{ marginBottom: 10 }}>
      <input className="input" style={{ maxWidth: 280 }} placeholder="Tìm tên, mã, phòng ban…" value={q} onChange={(e) => setQ(e.target.value)} />
      <span className="small muted">{draft ? 'Bấm vào một dòng để xem cách tính và thêm thưởng/khấu trừ.' : 'Đã chốt — chỉ xem. Bấm vào dòng để xem cách tính.'}</span>
      <div className="grow" /><a id="pr-print-all" className="btn sm" href={`/payroll/print/?run=${id}`} target="_blank" rel="noopener">🖨 In phiếu lương</a>{EXPORTS.map(([k, l]) => <button key={k} className="btn sm" data-export={k} onClick={() => exp(k, l)}>⬇ {l}</button>)}
    </div>
    <div className="card tbl-wrap" style={{ maxHeight: 'calc(100vh - 330px)' }}><table className="pay-tbl"><thead><tr><th className="stk">Nhân viên</th>{COLS.map(([k, l]) => <th key={k}>{l}</th>)}</tr></thead>
      <tbody>{items.map((i) => <tr key={i.id} style={{ cursor: 'pointer' }} onClick={() => setOpen(i.employeeId)} data-emp={i.employee.code}>
        <td className="stk"><b>{i.employee.name}</b> <span className="small muted">{i.employee.code}</span><div className="small muted">{i.employee.department}{i.payType === 'gio' ? ' · lương giờ' : ''}{!i.insurance.on ? ' · không BH' : ''}{i.adjustments.length ? ` · ${i.adjustments.length} điều chỉnh` : ''}</div></td>
        {COLS.map(([k]) => <td key={k} className={k === 'thucNhan' ? 'net' : ''}>{k === 'congChuan' || k === 'congThucTe' ? num2(i[k] as number) : vnd(i[k] as number)}</td>)}</tr>)}</tbody>
      <tfoot><tr><td className="stk">Tổng cộng ({items.length} người)</td>{COLS.map(([k]) => <td key={k}>{k === 'congChuan' || k === 'congThucTe' ? '' : vnd(tot(k))}</td>)}</tr></tfoot></table></div>

    {cur && <Breakdown item={cur} run={r} onClose={() => setOpen(null)} onChanged={reload} />}
    <Dialog open={unlock !== null} onClose={() => setUnlock(null)} title="Mở khoá bảng lương?" actions={<><button className="btn" onClick={() => setUnlock(null)}>Huỷ</button>
      <button className="btn danger" disabled={busy || (unlock ?? '').trim().length < 3} onClick={async () => { await act('unlock', 'Đã mở khoá — bảng lương về nháp', { reason: unlock!.trim() }); setUnlock(null); }}>Mở khoá</button></>}>
      <p>Bảng lương trở về <b>nháp</b> để sửa. Lý do được ghi vào nhật ký thay đổi.</p>
      <div className="field"><label>Lý do (bắt buộc)</label><input id="unlock-reason" className="input" autoFocus value={unlock ?? ''} onChange={(e) => setUnlock(e.target.value)} placeholder="VD: Bổ sung thưởng doanh số bị sót" /></div>
    </Dialog>
  </>;
}

const GROUP_LABEL: Record<string, string> = { cong: 'Ngày công', thu_nhap: 'Thu nhập', bao_hiem: 'Bảo hiểm bắt buộc (NLĐ đóng)', thue: 'Thuế thu nhập cá nhân', khau_tru: 'Khấu trừ khác', tong: '' };
function Breakdown({ item, run, onClose, onChanged }: { item: Item; run: Detail; onClose: () => void; onChanged: () => void }) {
  const toast = useToast(); const confirm = useConfirm(); const draft = run.status === 'nhap';
  const [f, setF] = useState<{ type: Adj['type']; amount: number | null; taxable: boolean; note: string }>({ type: 'thuong', amount: null, taxable: true, note: '' });
  const [busy, setBusy] = useState(false);
  async function add() {
    setBusy(true); try { await api(`/payroll/runs/${run.id}/adjustments`, { body: { employeeId: item.employeeId, ...f, amount: f.amount ?? 0 } }); toast('Đã thêm và tính lại', 'ok'); setF({ ...f, amount: null, note: '' }); onChanged(); }
    catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }
  async function del(a: Adj) {
    if (!(await confirm({ title: 'Xoá điều chỉnh?', danger: true, ok: 'Xoá', body: <p>{ADJ_TYPE_LABEL[a.type]} {vnd(a.amount)} đ {a.note && `(${a.note})`}</p> }))) return;
    try { await api('/payroll/adjustments/' + a.id, { method: 'DELETE' }); onChanged(); } catch (e: any) { toast(e.message, 'bad'); }
  }
  const groups: string[] = []; for (const l of item.lines) if (!groups.includes(l.group)) groups.push(l.group);
  const v = (l: Line) => (l.group === 'cong' ? num2(l.amount) : vnd(l.amount));
  return <Drawer open wide title={<>{item.employee.name} <span className="muted small">{item.employee.code} · {monthLabel(run.month)}</span></>} onClose={onClose} footer={<><a id="pr-print-one" className="btn" href={`/payroll/print/?run=${run.id}&emp=${item.employeeId}`} target="_blank" rel="noopener">🖨 In phiếu</a><button className="btn" onClick={onClose}>Đóng</button></>}>
    <div className="small muted">{item.employee.title} · {item.employee.department} · {item.employee.branch} (vùng {item.employee.region}) · {item.payType === 'gio' ? 'Lương giờ' : 'Lương tháng'} · Bảo hiểm: {item.insurance.on ? 'có' : 'không'} ({item.insurance.why})</div>
    <div className="small muted" style={{ marginTop: 4 }}>Đi trễ {item.attendance.lateCount} lần / {item.attendance.lateMinutes} phút · về sớm {item.attendance.earlyMinutes} phút{item.payType === 'gio' ? ` · ${num2(item.attendance.workedHours)} giờ làm` : ''}</div>
    <div id="breakdown">{groups.map((g) => <div key={g}>
      {GROUP_LABEL[g] && <div className="bd-group">{GROUP_LABEL[g]}</div>}
      {item.lines.filter((l) => l.group === g).map((l, i) => <div key={i} className={'bd-line' + (g === 'tong' ? ' tot' : '')}><div><div>{l.label}</div>{l.detail && <div className="d">{l.detail}</div>}</div><div className="v">{v(l)}{g !== 'cong' ? ' đ' : ''}</div></div>)}
    </div>)}</div>
    <div className="bd-group">Công ty đóng thêm (không trừ lương)</div>
    <div className="bd-line"><div>BHXH + BHYT + BHTN phần công ty</div><div className="v">{vnd(item.bhCty)} đ</div></div>
    <div className="bd-group">Thưởng / khấu trừ / tạm ứng tháng này</div>
    {item.adjustments.map((a) => <div key={a.id} className="bd-line"><div>{ADJ_TYPE_LABEL[a.type]}{a.note && ': ' + a.note}<div className="d">{a.type === 'thuong' || a.type === 'truy_linh' ? (a.taxable ? 'chịu thuế' : 'không chịu thuế') : 'trừ vào thực nhận'}</div></div>
      <div className="row"><span className="v">{vnd(a.amount)} đ</span>{draft && <button className="btn sm ghost" onClick={() => del(a)}>Xoá</button>}</div></div>)}
    {!item.adjustments.length && <div className="small muted">Chưa có.</div>}
    {draft ? <div className="card pad stack" style={{ boxShadow: 'none', marginTop: 10 }}>
      <div className="grid2">
        <div className="field"><label>Loại</label><select id="adj-type" className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as Adj['type'], taxable: e.target.value === 'thuong' || e.target.value === 'truy_linh' })}>{Object.entries(ADJ_TYPE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
        <div className="field"><label>Số tiền</label><MoneyInput id="adj-amount" value={f.amount} onChange={(x) => setF({ ...f, amount: x })} /></div>
      </div>
      <div className="field"><label>Ghi chú</label><input id="adj-note" className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="VD: Thưởng doanh số tháng" /></div>
      {(f.type === 'thuong' || f.type === 'truy_linh') && <label className="row small"><input type="checkbox" checked={f.taxable} onChange={(e) => setF({ ...f, taxable: e.target.checked })} /> Tính vào thu nhập chịu thuế</label>}
      <div className="row" style={{ justifyContent: 'flex-end' }}><button id="adj-add" className="btn primary" disabled={busy || !f.amount} onClick={add}>+ Thêm & tính lại</button></div>
    </div> : <div className="small muted" style={{ marginTop: 8 }}>Bảng lương đã chốt — mở khoá để sửa.</div>}
  </Drawer>;
}

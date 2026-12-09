'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { AuditRow } from '@/lib/types';
import { ErrorBox, fmtDateTime, Spinner, useToast } from '@/lib/ui';

const ACTION: Record<string, string> = {
  'branch.create': 'Thêm chi nhánh', 'branch.update': 'Sửa chi nhánh', 'branch.delete': 'Xoá chi nhánh',
  'department.create': 'Thêm phòng ban', 'department.update': 'Sửa phòng ban', 'department.delete': 'Xoá phòng ban',
  'employee.create': 'Thêm nhân viên', 'employee.update': 'Sửa hồ sơ nhân viên', 'employee.import': 'Nhập nhân viên từ Excel',
  'employee.reset_app': 'Cấp lại mã kích hoạt app', 'employee.web_password': 'Đặt mật khẩu web', 'password.change': 'Đổi mật khẩu',
  'punch.approve': 'Duyệt chấm công', 'punch.reject': 'Từ chối chấm công', 'punch.blocked_mock': 'Chặn chấm công (vị trí giả)',
  'schedule.set': 'Xếp ca', 'schedule.reset': 'Trả lịch về mặc định', 'shift.create': 'Thêm ca', 'shift.update': 'Sửa ca', 'shift.archive': 'Ngừng dùng ca',
  'document.create': 'Thêm giấy tờ', 'document.update': 'Sửa giấy tờ', 'document.delete': 'Xoá giấy tờ',
  'contract.create': 'Thêm hợp đồng', 'contract.update': 'Sửa hợp đồng', 'contract.delete': 'Xoá hợp đồng',
  'dependent.create': 'Thêm người phụ thuộc', 'dependent.update': 'Sửa người phụ thuộc', 'dependent.delete': 'Xoá người phụ thuộc', 'seed.hr': 'Tạo dữ liệu mẫu hồ sơ nhân sự',
};
const KEY: Record<string, string> = { name: 'tên', code: 'mã', count: 'số lượng', reason: 'lý do', changes: 'thay đổi', items: 'số ô', created: 'thêm mới', updated: 'cập nhật', employees: 'nhân viên', from: 'từ', to: 'đến', employee: 'nhân viên', title: 'tên', type: 'loại', file: 'file', number: 'số', startDate: 'bắt đầu', endDate: 'kết thúc', relation: 'quan hệ', fromMonth: 'từ tháng', toMonth: 'đến tháng' };

function detailText(d: Record<string, unknown>): string {
  if (!d || typeof d !== 'object') return '';
  return Object.entries(d).filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => {
    let s: string;
    if (Array.isArray(v)) s = v.length > 4 ? v.length + ' mục' : v.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(', ');
    else if (typeof v === 'object') s = Object.entries(v as Record<string, unknown>).map(([a, b]) => { if (b && typeof b === 'object' && 'from' in (b as object)) { const bb = b as { from: unknown; to: unknown }; return `${a}: ${JSON.stringify(bb.from)} → ${JSON.stringify(bb.to)}`; } return `${a}: ${typeof b === 'object' ? JSON.stringify(b) : String(b)}`; }).join('; ');
    else s = String(v);
    return (KEY[k] || k) + ': ' + s;
  }).join(' · ');
}

export default function AuditPage() {
  const toast = useToast();
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [more, setMore] = useState(true);
  async function load(before?: string) {
    setLoading(true); setErr(null);
    try { const r = await api<AuditRow[]>('/audit' + (before ? '?before=' + encodeURIComponent(before) : '')); setRows((x) => (before ? [...x, ...r] : r)); setMore(r.length >= 100); }
    catch (e: any) { if (before) toast(e.message, 'bad'); else setErr(e.message); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <ErrorBox error={err} retry={() => load()} />;
  return <div className="card pad">
    <div className="row between"><h3 style={{ margin: 0 }}>Nhật ký thay đổi</h3><button className="btn sm" onClick={() => load()}>↻ Làm mới</button></div>
    <p className="muted small">Mọi thao tác sửa dữ liệu đều được ghi lại: ai, lúc nào, sửa gì. Không ai sửa hay xoá được nhật ký.</p>
    {loading && !rows.length ? <Spinner /> : <div className="tbl-wrap"><table className="table"><thead><tr><th style={{ width: 150 }}>Thời gian</th><th style={{ width: 180 }}>Người làm</th><th style={{ width: 220 }}>Thao tác</th><th>Chi tiết</th></tr></thead>
      <tbody>{rows.map((l) => <tr key={l.id}><td className="nowrap">{fmtDateTime(l.at)}</td><td><b>{l.actorName}</b></td><td>{ACTION[l.action] || l.action}</td><td className="small muted" style={{ wordBreak: 'break-word' }}>{detailText(l.detail)}</td></tr>)}
        {!rows.length && <tr><td colSpan={4} className="empty">Chưa có thao tác nào.</td></tr>}</tbody></table></div>}
    {more && rows.length > 0 && <div className="center" style={{ marginTop: 12 }}><button className="btn" disabled={loading} onClick={() => load(rows[rows.length - 1].at)}>{loading ? 'Đang tải…' : 'Xem cũ hơn'}</button></div>}
  </div>;
}

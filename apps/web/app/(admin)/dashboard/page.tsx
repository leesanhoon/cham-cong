'use client';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAdmin } from '@/lib/admin';
import type { Dashboard } from '@/lib/types';
import { Avatar, ErrorBox, fmtDate, Spinner, useLoad, WD, wdOf } from '@/lib/ui';

export default function DashboardPage() {
  const a = useAdmin();
  const { data, error, loading, reload } = useLoad(() => api<Dashboard>('/dashboard'), []);
  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBox error={error || 'Lỗi'} retry={reload} />;
  const d = data;
  return <>
    {!a.isAdmin && <div className="iso" style={{ marginBottom: 14 }}>Bạn đăng nhập với vai trò <b>Quản lý</b>: chỉ thấy nhân viên phòng <b>{a.deptName(a.me.departmentId)}</b> (và phòng con). Các mục Nhập Excel, Nhật ký chỉ admin công ty mới có.</div>}
    <div className="row between wrap" style={{ marginBottom: 12 }}>
      <div><h3 style={{ margin: 0 }}>Hôm nay · {WD[wdOf(d.today)]} {fmtDate(d.today)}</h3>
        <span className="muted small">{d.scheduled} người có ca hôm nay / {d.employees} nhân viên đang làm</span></div>
      <button className="btn sm" onClick={reload}>↻ Làm mới</button>
    </div>
    <div className="stats">
      <div className="card stat"><span className="muted small">Có ca hôm nay</span><b>{d.scheduled}</b></div>
      <div className="card stat"><span className="muted small">Đã chấm đúng giờ</span><b style={{ color: 'var(--ok)' }}>{d.onTime}</b></div>
      <div className="card stat"><span className="muted small">Đi trễ</span><b style={{ color: 'var(--warn)' }}>{d.late}</b></div>
      <div className="card stat"><span className="muted small">Chưa chấm / vắng</span><b style={{ color: 'var(--bad)' }}>{d.notYet.length}</b></div>
      <Link href="/approvals/" className="card stat" style={{ textDecoration: 'none', color: 'inherit' }}><span className="muted small">Chờ duyệt (ngoài vùng)</span><b style={{ color: 'var(--info)' }}>{d.pending}</b></Link>
    </div>
    <div className="grid-2" style={{ marginTop: 16 }}>
      <div className="card pad"><div className="row between"><h3 style={{ margin: 0 }}>Chưa chấm công hôm nay</h3><span className="badge bad">{d.notYet.length}</span></div>
        <div className="tbl-wrap" style={{ maxHeight: 460 }}><table className="table" style={{ marginTop: 8 }}><tbody>
          {d.notYet.length ? d.notYet.map((e) => <tr key={e.id}>
            <td><div className="row"><Avatar e={e} size={28} /><div><b>{e.name}</b><div className="small muted">{e.code} · {a.deptName(e.departmentId)}</div></div></div></td>
            <td className="small">{e.shift ? <><span className="chip" style={{ background: e.shift.color }}>{e.shift.code}</span> {e.shift.start}–{e.shift.end}</> : ''}</td>
          </tr>) : <tr><td className="empty">Mọi người đã chấm công 🎉</td></tr>}
        </tbody></table></div></div>
      <div className="card pad"><h3>Tỉ lệ có chấm công 7 ngày</h3>
        <div className="bars">{d.week.map((b) => { const p = b.total ? Math.round((b.on / b.total) * 100) : 0; return <div key={b.date}><span>{b.total ? p + '%' : '—'}</span><i style={{ height: Math.max(p, 3) }} /><span>{WD[wdOf(b.date)]} {b.date.slice(8)}</span></div>; })}</div>
        <h3 style={{ marginTop: 16 }}>Vừa chấm công</h3>
        {d.latest.length ? d.latest.map((r) => <div key={r.id} className="row" style={{ padding: '6px 0', borderBottom: '1px solid var(--line2)' }}>
          {r.employee && <Avatar e={r.employee} size={26} />}
          <span className="grow"><b>{r.employee?.name}</b> <span className="muted small">{r.type === 'in' ? 'vào ca' : 'ra ca'}</span></span>
          <span className={'badge ' + (r.status === 'pending' ? 'info' : r.status === 'rejected' ? 'bad' : 'ok')}>{r.status === 'pending' ? 'chờ duyệt' : r.status === 'rejected' ? 'từ chối' : r.distanceM != null ? r.distanceM + ' m' : r.method === 'wifi' ? 'wifi' : 'hợp lệ'}</span>
          <b>{r.time}</b></div>) : <div className="muted">Chưa có ai chấm hôm nay.</div>}
      </div>
    </div>
  </>;
}

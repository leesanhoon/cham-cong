'use client';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAdmin } from '@/lib/admin';
import type { Dashboard, Expiring } from '@/lib/types';
import { CONTRACT_TYPE_LABEL, DOC_TYPE_LABEL } from '@cc/shared';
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
      <Link href="/leave/" id="dash-leave-pending" className="card stat" style={{ textDecoration: 'none', color: 'inherit' }}><span className="muted small">Đơn từ chờ duyệt</span><b style={{ color: 'var(--info)' }}>{(d.leavePending ?? 0) + (d.explainPending ?? 0)}</b><span className="small muted">{d.leavePending ?? 0} nghỉ phép · {d.explainPending ?? 0} giải trình</span></Link>
    </div>
    <div className="card pad" id="dash-onleave" style={{ marginTop: 16 }}><div className="row between"><h3 style={{ margin: 0 }}>Hôm nay nghỉ phép</h3><span className="badge brand">{d.onLeave?.length ?? 0}</span></div>
      {d.onLeave?.length ? <div className="row wrap" style={{ marginTop: 10, gap: 10 }}>{d.onLeave.map((e) => <div key={e.id} className="row" style={{ gap: 8, border: '1px solid var(--line)', borderRadius: 10, padding: '6px 10px' }}>
        <Avatar e={e} size={26} /><div><b>{e.name}</b><div className="small muted">{e.leave.name}{e.leave.part !== 'full' ? (e.leave.part === 'am' ? ' · sáng' : ' · chiều') : ''}</div></div></div>)}</div>
        : <div className="muted small" style={{ marginTop: 6 }}>Hôm nay không ai nghỉ phép.</div>}</div>
    <div className="grid-2" style={{ marginTop: 16 }}>
      <div className="card pad"><div className="row between"><h3 style={{ margin: 0 }}>Chưa chấm công hôm nay</h3><span className="badge bad">{d.notYet.length}</span></div>
        <div className="tbl-wrap" style={{ maxHeight: 460 }}><table className="table" style={{ marginTop: 8 }}><tbody>
          {d.notYet.length ? d.notYet.map((e) => <tr key={e.id}>
            <td><div className="row"><Avatar e={e} size={28} /><div><b>{e.name}</b><div className="small muted">{e.code} · {a.deptName(e.departmentId)}</div></div></div></td>
            <td className="small">{e.shift ? <><span className="chip" style={{ background: `color-mix(in srgb, ${e.shift.color} 78%, #000)` }}>{e.shift.code}</span> {e.shift.start}–{e.shift.end}</> : ''}</td>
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
    {a.isAdmin && <ExpiringCard />}
  </>;
}

/** Hợp đồng / giấy tờ sắp hết hạn trong 30 ngày (và đã quá hạn) — chỉ admin */
function ExpiringCard() {
  const a = useAdmin();
  const { data, error, reload } = useLoad(() => api<Expiring>('/hr/expiring?days=30'), []);
  const left = (n: number, exp: boolean) => exp ? <span className="badge bad">Quá hạn {-n} ngày</span> : <span className="badge warn">{n === 0 ? 'Hôm nay' : `Còn ${n} ngày`}</span>;
  const rows = data ? [
    ...data.contracts.map((c) => ({ key: 'c' + c.id, emp: c.employee, what: 'Hợp đồng ' + CONTRACT_TYPE_LABEL[c.type].toLowerCase(), sub: (c.number ? 'Số ' + c.number + ' · ' : '') + 'hết hạn ' + fmtDate(c.endDate), n: c.daysLeft, exp: c.expired, tab: 'contracts' })),
    ...data.documents.map((d) => ({ key: 'd' + d.id, emp: d.employee, what: DOC_TYPE_LABEL[d.type] + (d.title && d.title !== DOC_TYPE_LABEL[d.type] ? ' · ' + d.title : ''), sub: (d.number ? 'Số ' + d.number + ' · ' : '') + 'hết hạn ' + fmtDate(d.expiresAt), n: d.daysLeft, exp: d.expired, tab: 'docs' })),
  ].sort((x, y) => x.n - y.n) : [];
  return <div className="card pad" style={{ marginTop: 16 }}>
    <div className="row between"><h3 style={{ margin: 0 }}>Hợp đồng / giấy tờ sắp hết hạn (30 ngày)</h3>
      {data && <span className="row" style={{ gap: 6 }}><span className="badge bad">{rows.filter((r) => r.exp).length} quá hạn</span><span className="badge warn">{rows.filter((r) => !r.exp).length} sắp hết</span></span>}</div>
    {error ? <ErrorBox error={error} retry={reload} /> : !data ? <Spinner /> : !rows.length ? <div className="empty">Không có hợp đồng hay giấy tờ nào sắp hết hạn 👍</div> :
      <div className="tbl-wrap" style={{ maxHeight: 420 }}><table className="table" style={{ marginTop: 8 }}><tbody>
        {rows.map((r) => <tr key={r.key}>
          <td><Link href={`/employees/?id=${r.emp.id}&tab=${r.tab}`} className="row" style={{ textDecoration: 'none', color: 'inherit' }}><Avatar e={r.emp} size={28} /><div><b>{r.emp.name}</b><div className="small muted">{r.emp.code} · {a.deptName(r.emp.departmentId)}</div></div></Link></td>
          <td><b>{r.what}</b><div className="small muted">{r.sub}</div></td>
          <td className="right">{left(r.n, r.exp)}</td>
          <td className="right"><Link className="btn sm" href={`/employees/?id=${r.emp.id}&tab=${r.tab}`}>Mở hồ sơ →</Link></td>
        </tr>)}</tbody></table></div>}
  </div>;
}

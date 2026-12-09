'use client';
import { useState } from 'react';
import { fromMin, localDate, weekday } from '@cc/shared';
import { api, download, photoUrl } from '@/lib/api';
import { DeptOptions, useAdmin } from '@/lib/admin';
import type { DaySummary, Punch, Shift, Timesheet } from '@/lib/types';
import { cellOfDay, codeKind, codeLabel, Drawer, ErrorBox, fmtDate, METHOD_LABEL, MiniMap, osmLink, PUNCH_STATUS, Spinner, useLoad, useToast, WD } from '@/lib/ui';

export default function TimesheetPage() {
  const a = useAdmin(); const toast = useToast();
  const today = localDate(new Date());
  const months = Array.from({ length: 12 }, (_, i) => { const [y, m] = today.slice(0, 7).split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 - i, 1)); return d.toISOString().slice(0, 7); });
  const [month, setMonth] = useState(today.slice(0, 7));
  const [dept, setDept] = useState('');
  const [q, setQ] = useState('');
  const { data, error, loading, reload } = useLoad(() => api<Timesheet>(`/timesheet?month=${month}${dept ? '&departmentId=' + dept : ''}`), [month, dept]);
  const [day, setDay] = useState<{ empId: string; name: string; date: string } | null>(null);
  const [exporting, setExporting] = useState(false);

  async function exportXlsx() {
    setExporting(true);
    try { await download(`/timesheet/xlsx?month=${month}${dept ? '&departmentId=' + dept : ''}`, `bang-cong-${a.tenant.code}-${month}.xlsx`); toast('Đã xuất bảng công (2 sheet)', 'ok'); }
    catch (e: any) { toast(e.message, 'bad'); } finally { setExporting(false); }
  }
  const ql = q.trim().toLowerCase();
  const rows = (data?.employees || []).filter((e) => !ql || (e.name + ' ' + e.code).toLowerCase().includes(ql));

  return <>
    <div className="toolbar">
      <select className="input" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Tháng">{months.map((m) => <option key={m} value={m}>Tháng {m.slice(5)}/{m.slice(0, 4)}</option>)}</select>
      <select className="input" value={dept} onChange={(e) => setDept(e.target.value)} aria-label="Phòng ban"><DeptOptions all /></select>
      <input className="input" placeholder="Tìm tên, mã NV…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm" />
      <div className="grow" />
      <button className="btn" onClick={reload}>↻</button>
      <button className="btn primary" onClick={exportXlsx} disabled={exporting}>{exporting ? 'Đang xuất…' : '⬇ Xuất Excel bảng công'}</button>
    </div>
    <div className="legend" style={{ marginBottom: 10 }}>
      <span><b className="c-ok">✓</b>Đủ công</span><span><b className="c-late">T</b>Trễ / về sớm</span><span><b className="c-half">½</b>Thiếu 1 lần chấm (nửa công)</span><span><b className="c-absent">V</b>Vắng</span>
      <span><b className="c-pending">?</b>Chờ duyệt</span><span><b className="c-ok">•</b>Đang trong ca</span><span><b className="c-pending">+</b>Ngoài lịch</span><span>Ô trống = không có ca</span></div>
    <div className="legend" style={{ marginBottom: 10 }}><b style={{ color: 'var(--text)' }}>Nghỉ:</b><span><b className="c-leave">P</b>Phép năm</span><span><b className="c-leave">R</b>Việc riêng có lương</span><span><b className="c-leave-u">KL</b>Không lương</span><span><b className="c-leave-u">Ô</b>Ốm (BHXH)</span><span><b className="c-leave-u">TS</b>Thai sản</span><span><b className="c-leave">CT</b>Công tác</span><span><b className="c-leave">½P</b>Nghỉ nửa ngày</span><span className="muted">· Bấm vào ô để xem chi tiết, ảnh và vị trí</span></div>
    {error && <ErrorBox error={error} retry={reload} />}
    {loading && !data ? <Spinner /> : data && <div className="card tbl-wrap" style={{ maxHeight: 'calc(100vh - 250px)', minHeight: 300 }}><table className="ts"><thead><tr>
      <th className="name">Nhân viên ({rows.length})</th>
      {data.dates.map((d) => <th key={d} className={(weekday(d) === 0 ? 'we' : '') + (d === today ? ' today-col' : '')}>{d.slice(8)}<br /><span style={{ fontWeight: 400 }}>{WD[weekday(d)]}</span></th>)}
      <th style={{ minWidth: 60 }}>Ngày công</th><th style={{ minWidth: 60 }} title="Nghỉ có lương (phép năm, việc riêng)">Nghỉ CL</th><th style={{ minWidth: 60 }} title="Nghỉ không lương / ốm / thai sản">Nghỉ KL</th><th style={{ minWidth: 70 }}>Đi trễ</th><th style={{ minWidth: 66 }}>Về sớm</th><th>Vắng</th><th style={{ minWidth: 60 }}>Thiếu chấm</th><th style={{ minWidth: 60 }}>Chờ duyệt</th></tr></thead>
      <tbody>{rows.map((e) => <tr key={e.id}>
        <td className="name"><b>{e.name}</b><div className="small muted">{e.code} · {a.deptName(e.departmentId)}</div></td>
        {e.days.map((s) => { const [t, c] = cellOfDay(s); const sh = a.shiftById(s.shiftId) || data.shifts.find((x) => x.id === s.shiftId); const we = weekday(s.date) === 0;
          const clickable = s.code !== 'future' && (!!t || !!s.shiftId);
          return <td key={s.date} className={`${clickable ? 'c ' : ''}${c} ${we && !t ? 'we' : ''} ${s.date === today ? 'today-col' : ''}`}
            title={`${s.leave ? s.leave.name + (s.leave.part !== 'full' ? (s.leave.part === 'am' ? ' (sáng)' : ' (chiều)') : '') : codeLabel(s.code)}${s.excused ? ' · đã giải trình' : ''}${sh ? ' · ' + sh.code + ' ' + sh.start + '–' + sh.end : ''}${s.inMin != null ? ' · vào ' + fromMin(s.inMin) : ''}${s.outMin != null ? ' · ra ' + fromMin(s.outMin) : ''}${s.late ? ' · trễ ' + s.late + '′' : ''}${s.early ? ' · sớm ' + s.early + '′' : ''}`}
            onClick={clickable ? () => setDay({ empId: e.id, name: e.name, date: s.date }) : undefined}>{t}</td>; })}
        <td><b>{e.totals.work}</b></td><td>{e.totals.leavePaid || '–'}</td><td>{e.totals.leaveUnpaid || '–'}</td><td className="small">{e.totals.lateCount ? <>{e.totals.lateCount} lần<br />{e.totals.lateMin}′</> : '–'}</td>
        <td className="small">{e.totals.earlyMin ? e.totals.earlyMin + '′' : '–'}</td><td>{e.totals.absent || '–'}</td><td>{e.totals.missing || '–'}</td><td>{e.totals.pending || '–'}</td></tr>)}
        {!rows.length && <tr><td className="name empty" colSpan={data.dates.length + 9}>Không có nhân viên.</td></tr>}</tbody></table></div>}
    {day && <DayDrawer {...day} onClose={() => setDay(null)} />}
  </>;
}

function DayDrawer({ empId, name, date, onClose }: { empId: string; name: string; date: string; onClose: () => void }) {
  const a = useAdmin();
  const { data, error, loading } = useLoad(() => api<{ summary: DaySummary & { shiftId: string | null }; shift: Shift | null; punches: Punch[] }>(`/timesheet/day?employeeId=${empId}&date=${date}`), [empId, date]);
  return <Drawer open wide title={`${name} · ${WD[weekday(date)]} ${fmtDate(date)}`} onClose={onClose} footer={<button className="btn" onClick={onClose}>Đóng</button>}>
    {loading ? <Spinner /> : error || !data ? <ErrorBox error={error || 'Lỗi'} /> : <>
      <div className="row wrap" style={{ marginBottom: 12 }}>
        <span className={'badge ' + codeKind(data.summary.code)}>{codeLabel(data.summary.code)}</span>
        {data.shift && <span className="badge">{data.shift.name} · {data.shift.start}–{data.shift.end}</span>}
        {data.summary.leave && <span className="badge brand">{data.summary.leave.name}{data.summary.leave.part !== 'full' ? (data.summary.leave.part === 'am' ? ' · buổi sáng' : ' · buổi chiều') : ''}</span>}
        {data.summary.excused && <span className="badge ok">Trễ/sớm đã giải trình</span>}
        {data.summary.late > 0 && <span className="badge warn">Trễ {data.summary.late} phút</span>}
        {data.summary.early > 0 && <span className="badge warn">Về sớm {data.summary.early} phút</span>}
        <span className="badge brand">{data.summary.work} công</span></div>
      {data.punches.length ? data.punches.map((r) => { const b = r.branch || a.branches.find((x) => x.id === r.branchId); const [lbl, k] = PUNCH_STATUS[r.status];
        return <div key={r.id} className="card pad" style={{ marginBottom: 12, boxShadow: 'none' }}>
          <div className="row" style={{ alignItems: 'flex-start' }}>
            {r.hasPhoto ? <a href={photoUrl(r.id)} target="_blank" rel="noreferrer"><img src={photoUrl(r.id)} alt="ảnh chấm công" className="photo" style={{ width: 96, height: 120, borderRadius: 10, objectFit: 'cover' }} /></a> : <div className="photo" style={{ width: 96, height: 120, borderRadius: 10 }} />}
            <div className="grow"><h3 style={{ margin: 0 }}>{r.type === 'in' ? 'Vào ca' : 'Ra ca'} {r.time}</h3>
              <div className="small muted">Giờ máy chủ ghi nhận{r.offline ? ' · gửi chậm do mất mạng (giờ bấm trên máy)' : ''}</div>
              <div className="small" style={{ marginTop: 6 }}>📍 {b?.name || '—'} · {r.distanceM != null ? <>cách <b>{r.distanceM} m</b></> : 'không có GPS'}{r.lat != null && r.lng != null && <> · <a href={osmLink(r.lat, r.lng)} target="_blank" rel="noreferrer">bản đồ ↗</a></>}<br />
                📶 {r.wifiSsid || 'không có wifi'} · {METHOD_LABEL[r.method]}</div>
              {r.source === 'giai_trinh' && <div style={{ marginTop: 6 }}><span className="badge info">Bổ sung từ giải trình đã duyệt</span></div>}
              {r.note && <div className="small" style={{ marginTop: 6 }}>💬 {r.note}</div>}
              <div style={{ marginTop: 6 }}><span className={'badge ' + k}>{lbl}</span>{r.reviewReason && <span className="small muted"> Lý do: {r.reviewReason}</span>}</div></div></div>
          {b && <div style={{ marginTop: 10 }}><MiniMap radius={b.radiusM} dist={r.distanceM} w={440} h={160} /></div>}
        </div>; }) : <div className="empty">Không có lần chấm công nào trong ngày.</div>}
    </>}
  </Drawer>;
}
